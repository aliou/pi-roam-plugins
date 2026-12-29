import assert from "node:assert/strict";
import { it } from "node:test";
import * as THREE from "three";
import { makePlate, type Plate } from "../src/solids/index.ts";

const rectangle: Plate = {
  width: 40,
  depth: 24,
  thickness: 3,
  radius: 0,
  holes: [],
};

it("exports a centered Z-up rectangular solid with outward STL normals", () => {
  const { stl, volume } = makePlate(rectangle);
  const data = new DataView(stl.buffer, stl.byteOffset, stl.byteLength);
  const count = data.getUint32(80, true);
  assert.equal(count, 12);
  assert.equal(stl.length, 84 + 50 * count);
  assert.equal(volume, 40 * 24 * 3);
  for (let i = 0; i < count; i++) {
    const offset = 84 + 50 * i;
    const normal = new THREE.Vector3(
      ...[0, 4, 8].map((n) => data.getFloat32(offset + n, true)),
    );
    assert.equal(normal.length(), 1);
    for (let j = 0; j < 3; j++) {
      const base = offset + 12 + j * 12;
      const x = data.getFloat32(base, true);
      const y = data.getFloat32(base + 4, true);
      const z = data.getFloat32(base + 8, true);
      assert.equal(Math.abs(x), 20);
      assert.equal(Math.abs(y), 12);
      assert.ok(z === 0 || z === 3);
      assert.ok(normal.dot(new THREE.Vector3(x, y, z - 1.5)) > 0);
    }
  }
});

it("rotates preview triangles from Y up to Z up in STL for a rounded plate with through holes", () => {
  const { source, stl, volume } = makePlate({
    ...rectangle,
    radius: 12,
    holes: [
      { x: -8, z: 2, diameter: 5 },
      { x: 8, z: 2, diameter: 5 },
    ],
  });
  const data = new DataView(stl.buffer, stl.byteOffset, stl.byteLength);
  const count = data.getUint32(80, true);
  const material = new THREE.MeshStandardMaterial({ color: 0x517ad5 });
  let parts = 0;
  let views = 0;
  new Function("THREE", "api", source)(THREE, {
    material(color: number) {
      assert.equal(color, 0x517ad5);
      return material;
    },
    part(id: string, label: string, mesh: THREE.Mesh) {
      parts++;
      assert.equal(id, "plate");
      assert.equal(label, "Plate");
      assert.equal(mesh.material, material);
      const positions = mesh.geometry.getAttribute("position");
      assert.equal(positions.count, 3 * count);
      for (let j = 0; j < positions.count; j++) {
        const offset = 96 + 50 * Math.floor(j / 3) + 12 * (j % 3);
        assert.deepEqual(
          [positions.getX(j), -positions.getZ(j), positions.getY(j)],
          [0, 4, 8].map((n) => data.getFloat32(offset + n, true)),
        );
      }
      mesh.updateMatrixWorld();
      for (const x of [-8, 8]) {
        const ray = new THREE.Raycaster(
          new THREE.Vector3(x, 10, 2),
          new THREE.Vector3(0, -1, 0),
        );
        assert.equal(ray.intersectObject(mesh).length, 0);
      }
      const ray = new THREE.Raycaster(
        new THREE.Vector3(0, 10, 0),
        new THREE.Vector3(0, -1, 0),
      );
      assert.equal(ray.intersectObject(mesh)[0]?.point.y, 3);
    },
    view(label: string, position: number[], target: number[]) {
      views++;
      assert.equal(label, "Isometric");
      assert.ok(position[1] > 3);
      assert.deepEqual(target, [0, 1.5, 0]);
    },
  });
  assert.equal(parts, 1);
  assert.equal(views, 1);
  const exact =
    (40 * 24 - (4 - Math.PI) * 12 ** 2 - 2 * Math.PI * 2.5 ** 2) * 3;
  assert.ok(Math.abs(volume - exact) / exact < 0.002);
});

it("keeps all edges paired and oppositely oriented with 32 aligned holes", () => {
  const { stl } = makePlate({
    width: 100,
    depth: 80,
    thickness: 2,
    radius: 40,
    holes: Array.from({ length: 32 }, (_, i) => ({
      x: ((i % 8) - 3.5) * 8,
      z: (Math.floor(i / 8) - 1.5) * 8,
      diameter: 5,
    })),
  });
  const data = new DataView(stl.buffer, stl.byteOffset, stl.byteLength);
  const edges = new Set<string>();
  const count = data.getUint32(80, true);
  for (let i = 0; i < count; i++) {
    const vertices = [0, 12, 24].map((n) => {
      const base = 96 + 50 * i + n;
      return [0, 4, 8]
        .map((axis) => data.getFloat32(base + axis, true))
        .join(",");
    });
    for (const [j, a] of vertices.entries()) {
      const b = vertices[(j + 1) % 3];
      const edge = `${a}/${b}`;
      assert.notEqual(a, b);
      assert.ok(!edges.has(edge));
      edges.add(edge);
    }
  }
  for (const edge of edges) {
    const [a, b] = edge.split("/");
    assert.ok(edges.has(`${b}/${a}`));
  }
});

it("rejects unsafe dimensions, holes and complexity before exporting", () => {
  const hole = { x: 0, z: 0, diameter: 4 };
  const cases: [Partial<Plate>, RegExp][] = [
    [{ width: Infinity }, /dimensions/],
    [{ thickness: 0 }, /dimensions/],
    [{ depth: 10_001 }, /dimensions/],
    [{ radius: 13 }, /radius/],
    [{ holes: [{ ...hole, x: NaN }] }, /finite center/],
    [{ holes: [{ ...hole, diameter: 0 }] }, /diameter/],
    [{ holes: [{ ...hole, x: 18 }] }, /inside/],
    [{ radius: 10, holes: [{ ...hole, x: 17, z: 9 }] }, /inside/],
    [{ holes: [hole, { ...hole, x: 3 }] }, /overlap/],
    [{ holes: [hole, { ...hole, x: 4 }] }, /touch/],
    [{ holes: Array.from({ length: 33 }, () => hole) }, /32 holes/],
  ];
  for (const [overrides, error] of cases)
    assert.throws(() => makePlate({ ...rectangle, ...overrides }), error);
});
