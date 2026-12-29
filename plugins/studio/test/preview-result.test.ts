import assert from "node:assert/strict";
import { test } from "node:test";
import { cadStl } from "../src/web/cad-stl.ts";
import {
  compilePreview,
  type PreviewResult,
} from "../src/web/preview-result.ts";

const preview = {
  parts: [{ positions: new Float32Array([0, 0, 3, 2, 0, 3, 0, 4, 3]) }],
  step: new Uint8Array([5, 6]),
};

test("a rejected replacement keeps the last geometry and exports intact", async () => {
  const signal = new AbortController().signal;
  let state: PreviewResult<string, typeof preview> = { valid: preview };

  await compilePreview<string, typeof preview>(
    "replacement",
    signal,
    async () => {
      throw new Error("Viewer mesh budget exceeded");
    },
    (update) => {
      state = update(state);
    },
  );

  assert.equal(state.valid?.parts, preview.parts);
  assert.equal(state.valid?.step, preview.step);
  assert.equal(cadStl(state.valid.parts).getFloat32(104, true), 3);
  assert.deepEqual(state.failed, {
    inputs: "replacement",
    detail: "Error: Viewer mesh budget exceeded",
  });
});

test("a compile that resolves after abort cannot replace the last preview", async () => {
  const controller = new AbortController();
  const pending = Promise.withResolvers<typeof preview>();
  const initial = { valid: preview };
  let state: PreviewResult<string, typeof preview> = initial;
  const run = compilePreview(
    "obsolete",
    controller.signal,
    () => pending.promise,
    (update) => {
      state = update(state);
    },
  );

  controller.abort();
  pending.resolve({ ...preview, step: new Uint8Array([9]) });
  await run;

  assert.equal(state, initial);
});
