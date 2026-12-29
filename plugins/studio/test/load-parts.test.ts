import assert from "node:assert/strict";
import { it } from "node:test";
import { Box3, Vector3 } from "three";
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
