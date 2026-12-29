import assert from "node:assert/strict";
import { test } from "node:test";
import { cadStl } from "../src/web/cad-stl.ts";

const first = { positions: new Float32Array([0, 0, 3, 2, 0, 3, 0, 4, 3]) };
const second = { positions: new Float32Array([8, 1, 5, 9, 1, 5, 8, 2, 5]) };

function facet(stl: DataView, index: number) {
  return Array.from({ length: 12 }, (_, i) =>
    stl.getFloat32(84 + index * 50 + i * 4, true),
  );
}

test("CAD STL preserves the visible assembly's world coordinates and winding", () => {
  const stl = cadStl([first, second]);

  assert.equal(stl.getUint32(80, true), 2);
  assert.equal(stl.byteLength, 184);
  assert.deepEqual(facet(stl, 0), [0, 0, 1, ...first.positions]);
  assert.deepEqual(facet(stl, 1), [0, 0, 1, ...second.positions]);
});

test("CAD STL for one part keeps its placement without including other parts", () => {
  const stl = cadStl([second]);

  assert.equal(stl.getUint32(80, true), 1);
  assert.equal(stl.byteLength, 134);
  assert.deepEqual(facet(stl, 0), [0, 0, 1, ...second.positions]);
});
