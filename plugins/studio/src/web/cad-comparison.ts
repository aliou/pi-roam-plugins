import type { CadOutput, CadPart } from "../cad-output.ts";
import type { Revision } from "../contract.ts";
import { type Project, readProject } from "../project.ts";

type SavedCad = { row: Revision; project: Project };
export type CadComparison = { left: SavedCad; right: SavedCad };
type WipeSide = Pick<Revision, "task" | "version"> & { parts: CadPart[] };
export type CadWipe = { left: WipeSide; right: WipeSide };
type CurrentPreview = Pick<Revision, "task"> & {
  project: Project;
  parts: CadPart[];
};

function precedes(left: Revision, right: Revision) {
  return (
    left.artifact === right.artifact &&
    left.task !== right.task &&
    left.version < right.version
  );
}

export function previousSavedRevision(
  rows: readonly Revision[],
  selected: Revision,
) {
  return rows.find(
    (row) => row.version === selected.version - 1 && precedes(row, selected),
  );
}

export function readCadComparison(
  previous: { row: Revision; source: string },
  selected: SavedCad,
): CadComparison | null {
  if (!precedes(previous.row, selected.row)) return null;
  try {
    const project = readProject(previous.source);
    return project
      ? { left: { row: previous.row, project }, right: selected }
      : null;
  } catch {
    return null;
  }
}

export async function compileCadComparison(
  { left, right }: CadComparison,
  currentPreview: CurrentPreview | null,
  compile: (
    project: Project,
    options: { signal: AbortSignal },
  ) => Promise<CadOutput>,
  signal: AbortSignal,
): Promise<CadWipe> {
  async function partsFor({ row, project }: SavedCad) {
    signal.throwIfAborted();
    if (currentPreview?.task === row.task && currentPreview.project === project)
      return currentPreview.parts;
    const { parts } = await compile(project, { signal });
    signal.throwIfAborted();
    return parts;
  }

  const leftParts = await partsFor(left);
  const rightParts = await partsFor(right);
  signal.throwIfAborted();
  return {
    left: { task: left.row.task, version: left.row.version, parts: leftParts },
    right: {
      task: right.row.task,
      version: right.row.version,
      parts: rightParts,
    },
  };
}
