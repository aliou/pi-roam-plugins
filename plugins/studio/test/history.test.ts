import assert from "node:assert/strict";
import test from "node:test";
import type { Draft } from "../src/contract.ts";
import { applyRevision, revision } from "../src/history.ts";
import { type Project, projectSource, readProject } from "../src/project.ts";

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

const project = {
  entry: "blank.part",
  files: {
    "blank.part": `partdown 3
part blank {
  param width = 10 mm in 5 .. 20 mm
  param height = 8 mm in 5 .. 20 mm
}
`,
  },
};

function library(
  compile: (project: Project) => Promise<unknown>,
  source = projectSource(project),
) {
  const initial = revision([], { title: "Blank", source }, "published");
  const history = [initial];
  const sources = new Map([[initial.task, source]]);
  const save = async (draft: Draft, task: string) => {
    const row = revision(history, draft, task);
    if (!sources.has(task)) {
      history.push(row);
      sources.set(task, draft.source);
    }
    return row;
  };
  const apply = { artifact: initial.artifact, base: 1, task: initial.task };
  const edits = [
    { file: "blank.part", name: "width", value: 15 },
    { file: "blank.part", name: "height", value: 9 },
  ];
  return {
    initial,
    history,
    sources,
    save,
    apply: { ...apply, edits },
    deps: {
      read: async (task: string) => sources.get(task) ?? "",
      save,
      compile,
    },
  };
}

test("applies edits to the pinned source and replays the same edits without adding a revision", async () => {
  const expected = {
    ...project,
    files: {
      "blank.part": project.files["blank.part"]
        .replace("10 mm", "15 mm")
        .replace("8 mm", "9 mm"),
    },
  };
  const { apply, deps, history, initial, sources } = library(async (edited) => {
    assert.deepEqual(edited, expected);
  });

  const row = await applyRevision(history, apply, deps);
  const replay = await applyRevision(
    history,
    { ...apply, edits: [...apply.edits].reverse() },
    deps,
  );

  assert.deepEqual(replay, row);
  assert.deepEqual(history, [initial, row]);
  assert.equal(row.artifact, initial.artifact);
  assert.equal(row.title, initial.title);
  assert.equal(row.version, 2);
  assert.deepEqual(readProject(sources.get(row.task) ?? ""), expected);
  assert.equal(sources.get(initial.task), projectSource(project));
  await assert.rejects(
    applyRevision(history, { ...apply, edits: apply.edits.slice(0, 1) }, deps),
    /latest/,
  );
});

test("rejects a mismatched pinned task even when the version is current", async () => {
  const { apply, deps, history, initial } = library(async () => {});

  await assert.rejects(
    applyRevision(history, { ...apply, task: "another" }, deps),
    /latest/,
  );
  assert.deepEqual(history, [initial]);
});

for (const [name, edits, error] of [
  ["out-of-range", [{ name: "width", value: 21 }], /outside its range/],
  ["unknown", [{ name: "thickness", value: 10 }], /not editable/],
  [
    "duplicate",
    [
      { name: "width", value: 12 },
      { name: "width", value: 13 },
    ],
    /Duplicate edit/,
  ],
] as const) {
  test(`rejects ${name} edits against the saved source`, async () => {
    const { apply, deps, history, initial, sources } = library(async () => {});

    await assert.rejects(
      applyRevision(
        history,
        {
          ...apply,
          edits: edits.map((edit) => ({ ...edit, file: "blank.part" })),
        },
        deps,
      ),
      error,
    );
    assert.deepEqual(history, [initial]);
    assert.deepEqual([...sources.keys()], [initial.task]);
  });
}

test("leaves scene sources unchanged when asked to apply CAD edits", async () => {
  const { apply, deps, history, initial, sources } = library(
    async () => {},
    draft.source,
  );

  await assert.rejects(applyRevision(history, apply, deps), /Only CAD/);
  assert.deepEqual(history, [initial]);
  assert.equal(sources.get(initial.task), draft.source);
});

test("does not save a project that fails to compile", async () => {
  const { apply, deps, history, initial, sources } = library(async () => {
    throw new Error("Invalid geometry");
  });

  await assert.rejects(applyRevision(history, apply, deps), /Invalid geometry/);
  assert.deepEqual(history, [initial]);
  assert.deepEqual([...sources.keys()], [initial.task]);
});

test("cannot overwrite a designer revision saved during compilation", async () => {
  const compiling = Promise.withResolvers<void>();
  const compiled = Promise.withResolvers<void>();
  const { apply, deps, history, save, initial, sources } = library(() => {
    compiling.resolve();
    return compiled.promise;
  });

  const pending = applyRevision(history, apply, deps);
  await compiling.promise;
  const winner = await save(
    { ...draft, artifact: initial.artifact, base: 1 },
    "designer",
  );
  compiled.resolve();

  await assert.rejects(pending, {
    message:
      "This design changed. Open the latest revision and reapply your edits.",
  });
  assert.deepEqual(history, [initial, winner]);
  assert.deepEqual([...sources.keys()], [initial.task, winner.task]);
});
