import assert from "node:assert/strict";
import { test } from "node:test";
import { maxParameterEdits } from "../src/contract.ts";
import { type Project, parameters } from "../src/project.ts";
import {
  cadDraft,
  draftInputs,
  noInputs,
  withDraftInputs,
} from "../src/web/cad-draft.ts";

const project: Project = {
  entry: "main.asm",
  files: {
    "main.asm":
      'partdown 3\nassembly "Assembly" {\n  use first = part("first.part")\n  use second = part("second.part")\n}\n',
    "first.part":
      'partdown 3\npart "First" {\n  param width = 8 mm in 0..12 mm "Width"\n}\n',
    "second.part":
      'partdown 3\npart "Second" {\n  param width = 2 mm in 0..5 mm "Width"\n}\n',
  },
};

test("history uses published inputs and returning restores only the matching base draft", () => {
  const task = "v2-task";
  const key = "second.part:width";
  const fields = parameters(project);
  const drafts = withDraftInputs(new Map(), task, { [key]: "4.5" });

  const viewed = cadDraft(project, fields, draftInputs(drafts, task, true));
  assert.equal(viewed.kind, "ready");
  assert.deepEqual(viewed.edits, []);
  assert.deepEqual(draftInputs(drafts, "v1-task", true), {});
  assert.deepEqual(draftInputs(drafts, task, false), { [key]: "4.5" });
  assert.deepEqual(draftInputs(drafts, "v3-task", false), {});
  assert.deepEqual(
    draftInputs(withDraftInputs(drafts, task, noInputs), task, false),
    {},
  );
});

test("the preview and Apply target the same named parameter in the edited file", () => {
  const draft = cadDraft(project, parameters(project), {
    "second.part:width": "4.5",
  });

  assert.equal(draft.kind, "ready");
  assert.deepEqual(draft.edits, [
    { file: "second.part", name: "width", value: 4.5 },
  ]);
  assert.equal(draft.project.files["first.part"], project.files["first.part"]);
  assert.equal(
    draft.project.files["second.part"],
    'partdown 3\npart "Second" {\n  param width = 4.5 mm in 0..5 mm "Width"\n}\n',
  );
});

test("equivalent numeric input keeps the published project and has nothing to Apply", () => {
  const draft = cadDraft(project, parameters(project), {
    "first.part:width": "8.0",
  });

  assert.equal(draft.kind, "ready");
  assert.equal(draft.project, project);
  assert.deepEqual(draft.edits, []);
});

for (const [label, raw] of [
  ["blank", ""],
  ["out of range", "6"],
]) {
  test(`blocks preview and Apply when a parameter is ${label}`, () => {
    const fields = parameters(project);
    const field = fields.find(({ file }) => file === "second.part");

    const draft = cadDraft(project, fields, { "second.part:width": raw });

    assert.deepEqual(draft, { kind: "invalid", field });
  });
}

for (const count of [maxParameterEdits, maxParameterEdits + 1]) {
  test(`handles the Apply limit with ${count} changed parameters`, () => {
    const names = Array.from({ length: count }, (_, index) => `width_${index}`);
    const lines = names.map((name) => `  param ${name} = 2 mm in 1..4 mm`);
    const project = {
      entry: "block.part",
      files: {
        "block.part": `partdown 3\npart "Block" {\n${lines.join("\n")}\n}\n`,
      },
    };
    const inputs = Object.fromEntries(
      names.map((name) => [`block.part:${name}`, "3"]),
    );

    const draft = cadDraft(project, parameters(project), inputs);

    if (count > maxParameterEdits)
      assert.deepEqual(draft, { kind: "tooManyEdits" });
    else {
      assert.equal(draft.kind, "ready");
      assert.equal(draft.edits.length, maxParameterEdits);
    }
  });
}
