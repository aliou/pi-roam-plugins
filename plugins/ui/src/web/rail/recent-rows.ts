import type { SelectionRow, WorkspaceId } from "@earendil-works/pi-roam/v1";
import type { RailRow } from "@earendil-works/pi-roam/v1/web/coding";
import { PINNED_MARK } from "./selections.ts";

type SessionRow = SelectionRow<WorkspaceId>;

export function isPinnedRow(row: RailRow): boolean {
  return (
    row.kind === "workspace" &&
    row.presence.kind === "present" &&
    row.presence.marks[PINNED_MARK] === true
  );
}

export function railRow({
  row,
  kind,
  name,
  parent,
  touchedAt,
  attention,
  summary,
  marks,
}: SessionRow): RailRow {
  return {
    kind: "workspace",
    workspace: row,
    workspaceKind: kind,
    name,
    path: [parent, row],
    presence: { kind: "present", touchedAt, attention, summary, marks },
    access: undefined,
  };
}

export function recentRows(
  rows: readonly SessionRow[],
  pinnedProjects: ReadonlySet<WorkspaceId>,
): readonly RailRow[] {
  return rows
    .filter((row) => row.marks[PINNED_MARK] !== true)
    .filter((row) => !pinnedProjects.has(row.parent))
    .map(railRow);
}
