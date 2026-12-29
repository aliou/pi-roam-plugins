import { createHash } from "node:crypto";
import type { Apply, Draft, Revision } from "./contract.ts";
import {
  type Project,
  projectSource,
  readProject,
  withParameter,
} from "./project.ts";

const stale =
  "This design changed. Open the latest revision and reapply your edits.";

export function revision(
  history: readonly Revision[],
  draft: Draft,
  task: string,
): Revision {
  const saved = history.find((row) => row.task === task);
  if (saved) return { ...saved };
  const { artifact, base, title, source } = draft;
  if (!title.trim() || !source.trim())
    throw new Error("Provide a title and scene source.");
  if ((artifact === undefined) !== (base === undefined)) {
    throw new Error("Supply the artifact and base version together.");
  }
  const current = history.findLast((row) => row.artifact === artifact);
  if (artifact !== undefined && current?.version !== base)
    throw new Error(stale);
  return {
    artifact: artifact ?? crypto.randomUUID(),
    version: (current?.version ?? 0) + 1,
    title: title.trim(),
    task,
  };
}

export async function applyRevision(
  history: readonly Revision[],
  { artifact, base, task, edits }: Apply,
  {
    read,
    save,
    compile,
  }: {
    read: (task: string) => Promise<string>;
    save: (draft: Draft, task: string) => Promise<Revision>;
    compile: (project: Project) => Promise<unknown>;
  },
): Promise<Revision> {
  const keys = new Map<string, number>();
  for (const { file, name, value } of edits) {
    const key = JSON.stringify([file, name]);
    if (keys.has(key)) throw new Error(`Duplicate edit: ${file}:${name}`);
    keys.set(key, value);
  }
  const publication = `apply:${createHash("sha256")
    .update(JSON.stringify([artifact, base, task, [...keys].sort()]))
    .digest("hex")}`;
  const saved = history.find((row) => row.task === publication);
  if (saved) return saved;

  const current = history.findLast((row) => row.artifact === artifact);
  if (!current || current.version !== base || current.task !== task) {
    throw new Error(stale);
  }
  const original = await read(current.task);
  let project = readProject(original);
  if (!project) throw new Error("Only CAD projects have editable parameters.");
  for (const { file, name, value } of edits) {
    project = withParameter(project, file, name, value);
  }
  const source = projectSource(project);
  await compile(project);
  return save({ artifact, base, title: current.title, source }, publication);
}
