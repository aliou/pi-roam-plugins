import assert from "node:assert/strict";
import test from "node:test";
import { revision } from "../src/history.ts";

const draft = { title: "Desk", source: "api.part('top','Top',mesh)" };
test("an edit preserves identity and a replay returns the original publication even after an edit", () => {
  const initial = revision([], draft, "1");
  const edit = {
    ...draft,
    artifact: initial.artifact,
    base: 1,
    title: "Desk with legs",
  };
  const next = revision([initial], edit, "2");
  assert.equal(next.artifact, initial.artifact);
  assert.equal(next.version, 2);
  assert.deepEqual(revision([initial, next], draft, "1"), initial);
  assert.throws(() => revision([initial, next], edit, "3"), /latest/);
});
test("rejects orphan updates and empty designs", () => {
  assert.throws(() => revision([], { ...draft, base: 2 }, "1"));
  assert.throws(() =>
    revision([], { ...draft, artifact: "missing", base: 1 }, "2"),
  );
  assert.throws(() => revision([], { ...draft, source: " " }, "3"));
});
