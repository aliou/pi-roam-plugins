import type { SelectionRow, WorkspaceId } from "@earendil-works/pi-roam/v1";
import type { RailRow } from "@earendil-works/pi-roam/v1/web/coding";

type SessionRow = SelectionRow<WorkspaceId>;

const PINNED = "pi.coding.pinned";

export function recentRows(rows: readonly SessionRow[]): readonly RailRow[] {
  return rows.filter((row) => row.marks[PINNED] !== true).map(railRow);
}

function railRow({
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
