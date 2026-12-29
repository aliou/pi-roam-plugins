import assert from "node:assert/strict";
import test from "node:test";
import type { publishTool } from "../src/artifacts.ts";
import type { Draft, Revision } from "../src/contract.ts";
import { partdownSkill } from "../src/designer/partdown-skill.ts";
import {
  createProjectTools,
  requireSceneSource,
} from "../src/designer/project-tools.ts";
import { revision } from "../src/history.ts";
import { projectSource, readProject } from "../src/project.ts";

const files = Array.from(
  partdownSkill.matchAll(
    /^(\S+\.(?:asm|part))\n\n```partdown\n([\s\S]+?)```/gm,
  ),
  ([, path, source]) => ({ path: path ?? "", source: source ?? "" }),
);
const project = { entry: "main.asm", files };

function designer() {
  const rows: Revision[] = [];
  const sources = new Map<string, string>();
  const task = "test-task";
  const tools = createProjectTools(
    async (draft: Draft) => {
      const row = revision(rows, draft, task);
      if (!sources.has(task)) {
        rows.push(row);
        sources.set(task, draft.source);
      }
      return {
        output: [{ type: "text", text: JSON.stringify(row) }],
        details: row,
      };
    },
    async () => sources.get(task),
  );
  const [checkProject, publishProject] = tools;
  const api = {} as Parameters<typeof publishTool.execute>[1];
  const context = {} as Parameters<typeof publishTool.execute>[2];
  return {
    check: (input: typeof project) => checkProject.execute(input, api, context),
    publish: (input: typeof project) =>
      publishProject.execute(
        { title: "Spacer comparison", project: input },
        api,
        context,
      ),
    rows,
    sources,
  };
}

test("the skill's multi-file project checks two parts without publishing", async () => {
  const child = designer();
  const result = await child.check(project);
  assert.deepEqual(result.details, { ok: true });
  const message = result.output?.[0];
  assert.equal(message?.type, "text");
  assert.match(message.text, /2 parts.*Nothing was published/);
  assert.deepEqual(child.rows, []);
});

test("does not publish a project with an invalid referenced part", async () => {
  const child = designer();
  const input = {
    ...project,
    files: files.map((file) =>
      file.path === "round.part"
        ? { ...file, source: "partdown 3\npart {" }
        : file,
    ),
  };
  const result = await child.publish(input);
  assert.deepEqual(result.details, { ok: false });
  const message = result.output?.[0];
  assert.equal(message?.type, "text");
  assert.match(message.text, /Partdown project rejected: .+/);
  assert.deepEqual(child.rows, []);
});

test("publishes editable sources and returns only the saved revision identity", async () => {
  const child = designer();
  const result = await child.publish(project);
  const [saved] = child.rows;
  assert.equal(saved?.version, 1);
  assert.deepEqual(result.details, saved);
  const source = saved ? child.sources.get(saved.task) : undefined;
  assert.deepEqual(readProject(source ?? ""), {
    entry: project.entry,
    files: Object.fromEntries(files.map(({ path, source }) => [path, source])),
  });
});

test("replay retains the original publication when compilation is unavailable", async () => {
  const child = designer();
  const initial = await child.publish(project);
  const replay = await child.publish({ ...project, entry: "missing.asm" });
  assert.deepEqual(replay, initial);
  assert.deepEqual(child.rows, [initial.details]);
});

test("the scene publisher rejects a CAD envelope even if its geometry is invalid", () => {
  const source = projectSource({
    entry: "main.part",
    files: { "main.part": "partdown 3\npart {" },
  });
  assert.throws(() => requireSceneSource(source), /Use publish_project/);
  assert.doesNotThrow(() => requireSceneSource("api.part('box', 'Box', mesh)"));
});

test("check and publish both reject a project that exceeds the source limit", async () => {
  const child = designer();
  const input = {
    ...project,
    files: files.map((file) => ({
      ...file,
      source: `${file.source}\n// ${'"'.repeat(190000)}\n`,
    })),
  };

  const checked = await child.check(input);
  const published = await child.publish(input);

  assert.deepEqual(checked.details, { ok: false });
  assert.deepEqual(published, checked);
  assert.deepEqual(child.rows, []);
});
