import type { Draft, Revision } from "./contract.ts";

export function revision(
  history: readonly Revision[],
  draft: Draft,
  task: string,
): Revision {
  const saved = history.find((row) => row.task === task);
  if (saved) return saved;
  const { artifact, base, title, source } = draft;
  if (!title.trim() || !source.trim())
    throw new Error("Provide a title and scene source.");
  const current = history.findLast((row) => row.artifact === artifact);
  if (
    artifact === undefined
      ? base !== undefined
      : !current || current.version !== base
  )
    throw new Error(
      "Read the latest design before revising it. Supply its artifact and base version together.",
    );
  return {
    artifact: artifact ?? crypto.randomUUID(),
    version: (current?.version ?? 0) + 1,
    title: title.trim(),
    task,
  };
}
