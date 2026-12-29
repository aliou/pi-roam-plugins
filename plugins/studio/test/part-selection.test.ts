import assert from "node:assert/strict";
import { it } from "node:test";
import { createPartSelection } from "../src/web/viewer/part-selection.ts";

it("does not feed selection back when the parent rebuilds equivalent parts on rerender", () => {
  const parts = [{ id: "part-1" }];
  const reported: (string | null)[] = [];
  function rerender() {
    const rebuilt = parts.map((part) => ({ ...part }));
    selection.retain(new Set(rebuilt.map(({ id }) => id)));
  }
  const selection = createPartSelection((id) => {
    reported.push(id);
    if (reported.length === 1) rerender();
  });

  selection.select("part-1");

  assert.deepEqual(reported, ["part-1"]);
  assert.equal(selection.id, "part-1");
});

it("reports a cleared selection once when a rebuild removes the selected ID", () => {
  const reported: (string | null)[] = [];
  const selection = createPartSelection((id) => reported.push(id));
  selection.select("part-1");

  selection.retain(new Set(["part-2"]));
  selection.retain(new Set(["part-2"]));

  assert.deepEqual(reported, ["part-1", null]);
  assert.equal(selection.id, "");
});
