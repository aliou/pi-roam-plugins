import * as THREE from "three";
import { solidStl } from "./stl.ts";

export type Plate = {
  width: number;
  depth: number;
  thickness: number;
  radius: number;
  holes: { x: number; z: number; diameter: number }[];
};

function validate({ width, depth, thickness, radius, holes }: Plate) {
  const max = 10_000;
  const min = 0.00001;
  if (
    [width, depth, thickness].some(
      (n) => !Number.isFinite(n) || n < min || n > max,
    )
  ) {
    throw new RangeError(
      "Plate dimensions must be finite and between 0.00001 and 10000 mm",
    );
  }
  if (
    !Number.isFinite(radius) ||
    radius < 0 ||
    radius > Math.min(width, depth) / 2
  ) {
    throw new RangeError(
      "Plate radius must be between zero and half the shortest side",
    );
  }
  if (holes.length > 32)
    throw new RangeError("A plate supports at most 32 holes");

  const clearance = Math.max(width, depth) * 2 ** -22;
  for (const [i, { x, z, diameter }] of holes.entries()) {
    if (![x, z, diameter].every(Number.isFinite) || diameter < min) {
      throw new RangeError(
        `Hole ${i + 1} needs a finite center and diameter of at least 0.00001 mm`,
      );
    }
    const dx = Math.abs(x) - width / 2 + radius;
    const dz = Math.abs(z) - depth / 2 + radius;
    const distance =
      Math.hypot(Math.max(dx, 0), Math.max(dz, 0)) +
      Math.min(Math.max(dx, dz), 0) -
      radius;
    if (distance + diameter / 2 >= -clearance) {
      throw new RangeError(`Hole ${i + 1} must be strictly inside the plate`);
    }
    for (let j = 0; j < i; j++) {
      const other = holes[j];
      if (
        Math.hypot(x - other.x, z - other.z) <=
        (diameter + other.diameter) / 2 + clearance
      ) {
        throw new RangeError(`Holes ${j + 1} and ${i + 1} overlap or touch`);
      }
    }
  }
}

function geometry(three: typeof THREE, plate: Plate) {
  const { width, depth, thickness, radius, holes } = plate;
  const w = width / 2;
  const d = depth / 2;
  const corners = [
    [w, d],
    [-w, d],
    [-w, -d],
    [w, -d],
  ];
  const outline: THREE.Vector2[] = [];
  for (const [i, [x, z]] of corners.entries()) {
    if (!radius) {
      outline.push(new three.Vector2(x, z));
      continue;
    }
    for (let s = 0; s <= 16; s++) {
      const angle = ((i + s / 16) * Math.PI) / 2;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const point = new three.Vector2(
        Math.fround(
          x -
            Math.sign(x) * radius +
            radius * (Math.abs(cos) < 1e-15 ? 0 : cos),
        ),
        Math.fround(
          z -
            Math.sign(z) * radius +
            radius * (Math.abs(sin) < 1e-15 ? 0 : sin),
        ),
      );
      if (!outline.at(-1)?.equals(point)) outline.push(point);
    }
  }
  if (outline[0].equals(outline[outline.length - 1])) outline.pop();
  for (const [i, { x, z, diameter }] of holes.entries()) {
    for (const [j, a] of outline.entries()) {
      const b = outline[(j + 1) % outline.length];
      const dx = b.x - a.x;
      const dz = b.y - a.y;
      if (
        dx * (z - a.y) - dz * (x - a.x) <=
        (Math.hypot(dx, dz) * diameter) / 2
      ) {
        throw new RangeError(
          `Hole ${i + 1} must be inside the tessellated plate outline`,
        );
      }
    }
  }
  const cutouts = holes.map(({ x, z, diameter }) =>
    Array.from({ length: 64 }, (_, i) => {
      const angle = (-i * Math.PI) / 32 + Math.PI / 128;
      return new three.Vector2(
        Math.fround(x + (diameter / 2) * Math.cos(angle)),
        Math.fround(z + (diameter / 2) * Math.sin(angle)),
      );
    }),
  );
  const caps = three.ShapeUtils.triangulateShape(outline, cutouts);
  const rings = [outline, ...cutouts];
  const points = rings.flat();
  const n = points.length;
  const positions = new Float32Array(
    points
      .concat(points)
      .flatMap(({ x, y }, i) => [x, i < n ? 0 : thickness, y]),
  );
  const indices: number[] = [];
  for (const [a, b, c] of caps) indices.push(a, b, c, a + n, c + n, b + n);
  let start = 0;
  for (const ring of rings) {
    for (let i = 0; i < ring.length; i++) {
      const a = start + i;
      const b = start + ((i + 1) % ring.length);
      indices.push(b, a, a + n, b, a + n, b + n);
    }
    start += ring.length;
  }
  const indexed = new three.BufferGeometry();
  indexed.setAttribute("position", new three.BufferAttribute(positions, 3));
  indexed.setIndex(indices);
  return indexed;
}

export function makePlate(input: Plate): {
  source: string;
  stl: Uint8Array;
  volume: number;
} {
  validate(input);
  const { width, depth, thickness, radius, holes } = input;
  const plate = {
    width,
    depth,
    thickness,
    radius,
    holes: holes.map(({ x, z, diameter }) => ({ x, z, diameter })),
  };
  const { stl, volume } = solidStl(geometry(THREE, plate));
  const span = Math.max(width, depth, thickness);
  const target = [0, thickness / 2, 0];
  const source = `const geometry=(${geometry.toString()})(THREE,${JSON.stringify(plate)}).toNonIndexed();
geometry.computeVertexNormals();
api.part("plate","Plate",new THREE.Mesh(geometry,api.material(0x517ad5)));
api.view("Isometric",${JSON.stringify([span, span + target[1], span])},${JSON.stringify(target)});`;
  return { source, stl, volume };
}
