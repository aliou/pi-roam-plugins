import assert from "node:assert/strict";
import { it } from "node:test";
import type { CadPart } from "../src/cad-output.ts";
import { compile } from "../src/compile.ts";
import { projectSource } from "../src/project.ts";
import {
  compileCadComparison,
  previousSavedRevision,
  readCadComparison,
} from "../src/web/cad-comparison.ts";

const first = {
  artifact: "bracket",
  title: "Bracket",
  task: "first",
  version: 1,
};
const second = { ...first, task: "second", version: 2 };
const third = { ...first, task: "third", version: 3 };
const unrelated = { ...second, artifact: "fixture", task: "unrelated" };

function block(width: number) {
  const entry = "block.part";
  return {
    entry,
    files: {
      [entry]: `partdown 3
part "Block" {
  sketch outline on xy { shape = rect(${width} mm, 2 mm) }
  body = extrude(outline, 2 mm)
}`,
    },
  };
}

function widthOf(parts: CadPart[]) {
  const part = parts[0];
  assert.ok(part);
  const x = part.positions.filter((_, index) => index % 3 === 0);
  return Math.max(...x) - Math.min(...x);
}

function comparison() {
  const pair = readCadComparison(
    { row: first, source: projectSource(block(5)) },
    { row: second, project: block(8) },
  );
  assert.ok(pair);
  return pair;
}

it("uses the immediate predecessor within the selected artifact", () => {
  const previous = previousSavedRevision(
    [first, unrelated, second, third],
    third,
  );

  assert.equal(previous?.task, second.task);
});

it("does not offer a comparison for the first saved revision", () => {
  const previous = previousSavedRevision([first, second], first);

  assert.equal(previous, undefined);
});

it("does not compare an authored scene to saved CAD", () => {
  const pair = readCadComparison(
    { row: first, source: "return { objects: [] };" },
    { row: second, project: block(8) },
  );

  assert.equal(pair, null);
});

it("does not compare an older CAD revision from a different artifact", () => {
  const pair = readCadComparison(
    { row: first, source: projectSource(block(5)) },
    { row: unrelated, project: block(8) },
  );

  assert.equal(pair, null);
});

it("can compare an explicitly chosen older revision rather than the default", () => {
  const pair = readCadComparison(
    { row: first, source: projectSource(block(5)) },
    { row: third, project: block(8) },
  );

  assert.deepEqual(
    [pair?.left.row.task, pair?.right.row.task],
    [first.task, third.task],
  );
});

it("keeps each saved task and version attached to its own geometry", async () => {
  const pair = comparison();
  const { signal } = new AbortController();

  const wipe = await compileCadComparison(pair, null, compile, signal);

  assert.deepEqual(
    [wipe.left, wipe.right].map(({ task, version, parts }) => [
      task,
      version,
      widthOf(parts),
    ]),
    [
      [first.task, first.version, 5],
      [second.task, second.version, 8],
    ],
  );
});

it("reuses the current preview of the pinned saved revision", async () => {
  const pair = comparison();
  const project = pair.right.project;
  const { parts } = await compile(project);
  const { signal } = new AbortController();

  const wipe = await compileCadComparison(
    pair,
    { task: second.task, project, parts },
    compile,
    signal,
  );

  assert.equal(wipe.right.parts, parts);
});

it("compiles the saved source instead of presenting an edited preview under its label", async () => {
  const pair = comparison();
  const project = block(21);
  const { parts } = await compile(project);
  const { signal } = new AbortController();

  const wipe = await compileCadComparison(
    pair,
    { task: second.task, project, parts },
    compile,
    signal,
  );

  assert.equal(widthOf(wipe.right.parts), 8);
});

it("does not reuse a preview tagged with a different saved task", async () => {
  const pair = comparison();
  const project = pair.right.project;
  const { parts } = await compile(project);
  const { signal } = new AbortController();

  const wipe = await compileCadComparison(
    pair,
    { task: third.task, project, parts },
    compile,
    signal,
  );

  assert.notEqual(wipe.right.parts, parts);
  assert.equal(widthOf(wipe.right.parts), 8);
});

it("never returns a partial comparison when the earlier CAD cannot compile", async () => {
  const { entry, files } = block(5);
  const bad = {
    entry,
    files: { [entry]: files["block.part"].replace("rect(", "bogus(") },
  };
  const pair = readCadComparison(
    { row: first, source: projectSource(bad) },
    { row: second, project: block(8) },
  );
  assert.ok(pair);

  await assert.rejects(
    compileCadComparison(pair, null, compile, new AbortController().signal),
    /unsupported profile bogus/,
  );
});

it("does not publish the pair if a superseded baseline finishes anyway", async () => {
  const pair = comparison();
  const controller = new AbortController();
  const output = await compile(pair.left.project);
  const preview = await compile(pair.right.project);
  const late = Promise.withResolvers<typeof output>();
  const reason = new Error("Comparison closed");

  const job = compileCadComparison(
    pair,
    { task: second.task, project: pair.right.project, parts: preview.parts },
    () => late.promise,
    controller.signal,
  );
  controller.abort(reason);
  late.resolve(output);

  await assert.rejects(job, (error) => error === reason);
});
