import assert from "node:assert/strict";
import { it } from "node:test";
import {
  Box3,
  BufferGeometry,
  Color,
  ConeGeometry,
  ExtrudeGeometry,
  LineBasicMaterial,
  LineSegments,
  Path,
  Raycaster,
  Shape,
  Vector3,
} from "three";
import { createCadInspection } from "../src/web/viewer/cad-inspection.ts";
import { loadParts } from "../src/web/viewer/load-parts.ts";

function part(positions = new Float32Array([1, 2, 3, 5, 2, 3, 1, 8, 3])) {
  return { id: "part-1", name: "Part one", color: "#1256ab", positions };
}

it("keeps world millimetres and converts CAD Z-up to a right-handed Y-up frame", () => {
  const assembled = loadParts([part()]);

  const box = new Box3().setFromObject(assembled.root);
  assert.deepEqual(box.min.toArray(), [1, 3, -8]);
  assert.deepEqual(box.getSize(new Vector3()).toArray(), [4, 0, 6]);
  const normal = assembled.parts[0]?.object.geometry.getAttribute("normal");
  assert.equal(normal?.getY(0), 1);
});

it("leaves caller coordinates unchanged and preserves part identity and color", () => {
  const input = part();
  const before = input.positions.slice();

  const [view] = loadParts([input]).parts;

  assert.deepEqual(input.positions, before);
  assert.equal(view?.id, input.id);
  assert.equal(view?.label, input.name);
  assert.equal(view?.object.material.color.getHexString(), "1256ab");
});

it("draws the face perimeter without its tessellation diagonal", () => {
  const positions = new Float32Array([
    0, 0, 0, 4, 0, 0, 0, 6, 0, 0, 6, 0, 4, 0, 0, 4, 6, 0,
  ]);

  const [view] = loadParts([part(positions)]).parts;

  assert.equal(view?.outline.geometry.getAttribute("position").count, 8);
});

it("smooths curved facets without softening a sharp crease", () => {
  const positions = new Float32Array([
    0, 0, 0, 4, 0, 0, 0, 6, 0, 4, 0, 0, 0, 0, 0, 0, -6, 1, 0, 6, 0, 0, 0, 0, 0,
    0, 4,
  ]);

  const [view] = loadParts([part(positions)]).parts;
  const normals = view?.object.geometry.getAttribute("normal");

  assert.deepEqual(
    [normals?.getZ(0).toFixed(2), normals?.getZ(3).toFixed(2)],
    ["-0.08", "-0.08"],
  );
  assert.equal(normals?.getX(8), -1);
});

it("explodes in world space while reporting assembled dimensions", () => {
  const left = part();
  const right = {
    ...part(new Float32Array([11, 2, 3, 15, 2, 3, 11, 8, 3])),
    id: "part-2",
  };
  const { root, parts } = loadParts([left, right]);
  const bounds = new Box3().setFromObject(root);
  const inspection = createCadInspection();
  const size = inspection.setParts(
    parts,
    bounds,
    bounds.getCenter(new Vector3()),
    10,
  );

  inspection.explode(100);

  assert.equal(size, "14 × 6 × 0 mm");
  assert.equal(inspection.size(left.id), "4 × 6 × 0 mm");
  assert.equal(parts[0]?.object.position.x, -7.5);
  assert.equal(parts[1]?.object.position.x, 7.5);
  inspection.explode(0);
  assert.deepEqual(new Box3().setFromObject(root), bounds);
});

it("excludes clipped triangles from selection on the CAD vertical axis", () => {
  const { root, parts } = loadParts([
    part(new Float32Array([0, 0, 2, 4, 0, 4, 0, 6, 8])),
  ]);
  const bounds = new Box3().setFromObject(root);
  const inspection = createCadInspection();
  inspection.setParts(parts, bounds, bounds.getCenter(new Vector3()), 6);
  const below = new Vector3(0, 3, 0);
  const above = new Vector3(0, 7, 0);

  inspection.clip(true, "z", 50, false);

  assert.equal(inspection.includes(below), true);
  assert.equal(inspection.includes(above), false);
  inspection.clip(true, "z", 50, true);
  assert.equal(inspection.includes(below), false);
  assert.equal(inspection.includes(above), true);
});

it("caps a closed cut without filling its hole and flips the exposed face", () => {
  const shape = new Shape()
    .moveTo(-4, -4)
    .lineTo(4, -4)
    .lineTo(4, 4)
    .lineTo(-4, 4)
    .closePath();
  shape.holes.push(
    new Path()
      .moveTo(-2, -2)
      .lineTo(-2, 2)
      .lineTo(2, 2)
      .lineTo(2, -2)
      .closePath(),
  );
  const solid = new ExtrudeGeometry(shape, { depth: 6, bevelEnabled: false });
  const { root, parts } = loadParts([
    part(new Float32Array(solid.getAttribute("position").array)),
  ]);
  const bounds = new Box3().setFromObject(root);
  const inspection = createCadInspection();
  inspection.setParts(parts, bounds, bounds.getCenter(new Vector3()), 6);
  const hit = (x: number, y: number, direction: number) => {
    root.updateMatrixWorld(true);
    const ray = new Raycaster(
      new Vector3(x, y, -0.5),
      new Vector3(0, direction, 0),
    );
    return ray.intersectObjects(inspection.cutFaces())[0]?.point.y;
  };

  inspection.clip(true, "z", 50, false);
  assert.equal(hit(3, 10, -1), 3);
  assert.equal(hit(0, 10, -1), undefined);
  assert.equal(hit(3, -10, 1), undefined);
  inspection.clip(true, "z", 50, true);
  assert.equal(hit(3, -10, 1), 3);
  inspection.clip(false, "z", 50, true);
  assert.equal(hit(3, -10, 1), undefined);
});

it("caps both lobes of a closed saddle at the exact section midpoint", () => {
  const corners = [
    [-2, -2, 2],
    [2, -2, -1],
    [2, 2, 2],
    [-2, 2, -1],
  ].map(([x, y, z]) => ({ top: [x, y, z], bottom: [x, y, -2] }));
  const solid: number[][][] = [];
  for (const [i, { top, bottom }] of corners.entries()) {
    const next = corners[(i + 1) % corners.length];
    assert.ok(next);
    solid.push(
      [[0, 0, 0], top, next.top],
      [next.top, top, bottom],
      [next.top, bottom, next.bottom],
      [[0, 0, -2], next.bottom, bottom],
    );
  }
  const { root, parts } = loadParts([part(new Float32Array(solid.flat(2)))]);
  const bounds = new Box3().setFromObject(root);
  const inspection = createCadInspection();
  inspection.setParts(parts, bounds, bounds.getCenter(new Vector3()), 6);

  inspection.clip(true, "z", 50, false);

  root.updateMatrixWorld(true);
  const hit = (x: number, z: number) => {
    const ray = new Raycaster(new Vector3(x, 10, -z), new Vector3(0, -1, 0));
    return ray.intersectObjects(inspection.cutFaces())[0]?.point.y;
  };
  assert.deepEqual(
    [hit(-1.5, -1.5), hit(1.5, 1.5), hit(-1.5, 1.5), hit(1.5, -1.5)],
    [0, 0, undefined, undefined],
  );
});

it("shows the intersection of an open mesh without inventing a cap", () => {
  const { root, parts } = loadParts([
    part(new Float32Array([0, 0, 0, 4, 0, 10, 0, 4, 10])),
  ]);
  const bounds = new Box3().setFromObject(root);
  const inspection = createCadInspection();
  inspection.setParts(parts, bounds, bounds.getCenter(new Vector3()), 6);
  inspection.clip(true, "z", 50, false);

  assert.deepEqual(inspection.cutFaces(), []);
  const contour = parts[0]?.object.children.find(
    (child) => child.renderOrder === 2,
  );
  assert.ok(contour?.visible);
  assert.ok(
    "geometry" in contour && contour.geometry instanceof BufferGeometry,
  );
  const points = contour.geometry.getAttribute("position");
  assert.equal(points.count, 2);
  assert.equal(points.getY(0), 5);
  assert.equal(points.getY(1), 5);
});

it("keeps the selected outline visible when model edges are hidden", () => {
  const input = part();
  const {
    root,
    parts: [modelPart],
  } = loadParts([input]);
  assert.ok(modelPart);
  const bounds = new Box3().setFromObject(root);
  const inspection = createCadInspection();
  inspection.setParts([modelPart], bounds, bounds.getCenter(new Vector3()), 6);
  const { outline, object } = modelPart;
  const selection = new Color("#5789d2");
  inspection.display(false, false);

  inspection.highlight(input.id, selection);

  assert.equal(outline.visible, true);
  assert.equal(outline.material.color.getHexString(), "5789d2");
  assert.equal(object.material.color.getHexString(), "1256ab");

  inspection.highlight("", selection);

  assert.equal(outline.visible, false);
});

it("marks the section contour when the selected part's crease edges are clipped away", () => {
  const cone = new ConeGeometry(5, 10, 32).rotateX(Math.PI / 2).toNonIndexed();
  const positions = Float32Array.from(
    cone.getAttribute("position").array,
    (value) => Math.round(value * 1e5) / 1e5,
  );
  const input = part(positions);
  const { root, parts } = loadParts([input]);
  const [model] = parts;
  assert.ok(model);
  const bounds = new Box3().setFromObject(root);
  const inspection = createCadInspection();
  inspection.setParts(parts, bounds, bounds.getCenter(new Vector3()), 8);
  const selection = new Color("#5789d2");
  inspection.highlight(input.id, selection);

  inspection.clip(true, "z", 50, true);

  const edges = model.outline.geometry.getAttribute("position");
  const endpoint = new Vector3();
  assert.ok(edges.count > 0);
  for (let i = 0; i < edges.count; i++) {
    endpoint.fromBufferAttribute(edges, i);
    assert.equal(inspection.includes(endpoint), false);
  }
  assert.equal(inspection.cutFaces().length, 1);
  const contour = model.object.children.find(
    (child) => child instanceof LineSegments && child !== model.outline,
  );
  assert.ok(contour instanceof LineSegments);
  assert.equal(contour.visible, true);
  assert.ok(contour.material instanceof LineBasicMaterial);
  assert.equal(contour.material.color.getHexString(), "5789d2");
  assert.equal(model.object.material.color.getHexString(), "1256ab");

  inspection.highlight("", selection);
  assert.equal(
    contour.material.color.getHex(),
    new Color(input.color).multiplyScalar(0.27).getHex(),
  );
});

it("rejects duplicate IDs so picking identifies exactly one part", () => {
  assert.throws(() => loadParts([part(), part()]), /duplicate ID/);
});

it("rejects incomplete triangles", () => {
  assert.throws(
    () => loadParts([part(new Float32Array(10))]),
    /Invalid CAD part/,
  );
});

it("rejects non-finite world coordinates", () => {
  const input = part();
  input.positions[8] = Infinity;

  assert.throws(() => loadParts([input]), /CAD positions/);
});

it("caps the total geometry across individually valid parts", () => {
  const positions = new Float32Array(540_000);
  const first = part(positions);
  const second = { ...part(positions), id: "part-2" };

  const [accepted] = loadParts([first]).parts;
  assert.equal(
    accepted?.object.geometry.getAttribute("position").count,
    180_000,
  );

  assert.throws(() => loadParts([first, second]), /CAD positions/);
});
