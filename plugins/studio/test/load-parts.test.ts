import assert from "node:assert/strict";
import { it } from "node:test";
import { Box3, Color, Vector3 } from "three";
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

it("highlights the selected part without changing the model color after deselection", () => {
  const input = part();
  const { root, parts } = loadParts([input]);
  const bounds = new Box3().setFromObject(root);
  const inspection = createCadInspection();
  inspection.setParts(parts, bounds, bounds.getCenter(new Vector3()), 6);
  const material = parts[0]?.object.material;
  const accent = new Color("#5789d2");

  inspection.highlight(input.id, accent);

  assert.equal(material?.color.getHexString(), "5284cd");
  inspection.highlight("", accent);
  assert.equal(material?.color.getHexString(), "1256ab");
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
