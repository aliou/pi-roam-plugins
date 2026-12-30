import assert from "node:assert/strict";
import { test } from "node:test";
import { projectSource, withParameter } from "../src/project.ts";
import { displayedRevision, revisionChanges } from "../src/web/cad-revision.ts";

const base = {
  artifact: "assembly",
  title: "Assembly",
  task: "base",
  version: 1,
};
const saved = { ...base, task: "saved", version: 2 };
const other = { ...base, task: "other", version: 3 };

const project = {
  entry: "main.asm",
  files: {
    "main.asm":
      'partdown 3\nassembly test {\n use body = part("body.part")\n}\n',
    "body.part":
      'partdown 3\npart body {\n param wall = 2 mm in 1..5 mm "Wall thickness"\n}\n',
  },
};

test("an Apply response waits for its exact manifest task instead of reopening the base", () => {
  assert.equal(displayedRevision([base], saved.task), undefined);
  assert.equal(displayedRevision([base, other], saved.task), undefined);
  assert.equal(displayedRevision([base, saved, other], saved.task), saved);
});

test("Latest follows the manifest until a specific revision is selected", () => {
  assert.equal(displayedRevision([base, saved, other], ""), other);
});

test("revision history reports a changed parameter against the predecessor", () => {
  const after = withParameter(project, "body.part", "wall", 2.5);

  const result = revisionChanges(projectSource(project), projectSource(after));

  assert.deepEqual(result, {
    kind: "project",
    entry: "",
    files: [
      {
        name: "body.part",
        status: "changed",
        edits: [
          {
            name: "wall",
            label: "Wall thickness",
            value: 2.5,
            before: 2,
            unit: "mm",
          },
        ],
      },
    ],
  });
});

test("revision history reports replaced files without inventing parameter edits", () => {
  const after = {
    entry: "other.part",
    files: { "other.part": "partdown 3\npart other {}\n" },
  };

  const result = revisionChanges(projectSource(project), projectSource(after));

  assert.deepEqual(result, {
    kind: "project",
    entry: "other.part",
    files: [
      { name: "main.asm", status: "removed", edits: [] },
      { name: "body.part", status: "removed", edits: [] },
      { name: "other.part", status: "added", edits: [] },
    ],
  });
});

test("revision history distinguishes changed scene source from identical source", () => {
  assert.deepEqual(revisionChanges("return first;", "return second;"), {
    kind: "source",
  });
  assert.deepEqual(revisionChanges("return first;", "return first;"), {
    kind: "unchanged",
  });
});
