import assert from "node:assert/strict";
import { test } from "node:test";
import { displayedRevision } from "../src/web/cad-revision.ts";

const base = {
  artifact: "assembly",
  title: "Assembly",
  task: "base",
  version: 1,
};
const saved = { ...base, task: "saved", version: 2 };
const other = { ...base, task: "other", version: 3 };

test("an Apply response waits for its exact manifest task instead of reopening the base", () => {
  assert.equal(displayedRevision([base], saved.task), undefined);
  assert.equal(displayedRevision([base, other], saved.task), undefined);
  assert.equal(displayedRevision([base, saved, other], saved.task), saved);
});

test("Latest follows the manifest until a specific revision is selected", () => {
  assert.equal(displayedRevision([base, saved, other], ""), other);
});
