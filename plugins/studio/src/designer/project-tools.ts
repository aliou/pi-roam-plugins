import {
  arr,
  checkValue,
  int,
  obj,
  opt,
  type Static,
  str,
} from "@earendil-works/pi-roam/v1";
import { defineTool } from "@earendil-works/pi-roam/v1/worker";
import type { publishTool } from "../artifacts.ts";
import { compile } from "../compile.ts";
import { Draft } from "../contract.ts";
import { projectSource, readProject } from "../project.ts";

export function requireSceneSource(source: string) {
  if (readProject(source)) {
    throw new Error("Use publish_project for Partdown projects.");
  }
}

const ProjectInput = obj({
  entry: str({ min: 1 }),
  files: arr(obj({ path: str({ min: 1 }), source: str({ min: 1 }) }), {
    min: 1,
  }),
});

async function check({ entry, files }: Static<typeof ProjectInput>) {
  try {
    const sources = Object.fromEntries(
      files.map(({ path, source }) => [path, source]),
    );
    if (Object.keys(sources).length !== files.length) {
      throw new Error("Each project file needs a distinct path.");
    }
    const project = { entry, files: sources };
    const source = projectSource(project);
    const { parts } = await compile(project);
    return { ok: true, source, parts: parts.length } as const;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      ok: false,
      message: `Partdown project rejected: ${message}`,
    } as const;
  }
}

export function createProjectTools(
  publish: typeof publishTool.execute,
  savedSource: (
    api: Parameters<typeof publishTool.execute>[1],
    context: Parameters<typeof publishTool.execute>[2],
  ) => Promise<string | undefined>,
) {
  const checkProject = defineTool({
    name: "check_project",
    description:
      "Compile the complete Partdown project and report diagnostics without publishing. Use the same entry and files for publication.",
    parameters: ProjectInput,
    replay: "safe",
    executionMode: "sequential",
    async execute(project) {
      const result = await check(project);
      const text = result.ok
        ? `Partdown compiled and STEP export succeeded (${result.parts} parts). Nothing was published.`
        : result.message;
      return { output: [{ type: "text", text }], details: { ok: result.ok } };
    },
  });
  const publishProject = defineTool({
    name: "publish_project",
    description:
      "Compile and publish a complete Partdown project. Failed validation or compilation does not publish. For a revision use the provided artifact and base; omit both for a separate design.",
    parameters: obj({
      title: str({ min: 1, max: 160 }),
      project: ProjectInput,
      artifact: opt(str()),
      base: opt(int({ min: 1 })),
    }),
    replay: "safe",
    executionMode: "sequential",
    async execute({ project, ...draft }, api, context) {
      const saved = await savedSource(api, context);
      if (saved !== undefined) {
        return publish({ ...draft, source: saved }, api, context);
      }
      const result = await check(project);
      if (!result.ok) {
        return {
          output: [{ type: "text", text: result.message }],
          details: { ok: false },
        };
      }
      const publication = { ...draft, source: result.source };
      const invalid = checkValue(Draft, publication);
      if (invalid) {
        return {
          output: [
            { type: "text", text: `Cannot publish project: ${invalid}` },
          ],
          details: { ok: false },
        };
      }
      return publish(publication, api, context);
    },
  });
  return [
    { ...checkProject, direct: true, callers: ["model"] },
    { ...publishProject, direct: true, callers: ["model"] },
  ] as const;
}
