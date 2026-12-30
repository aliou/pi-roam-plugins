import { Project } from "@earendil-works/pi-roam/v1/coding";
import type { RailRow } from "@earendil-works/pi-roam/v1/web/coding";
import { isPinnedRow } from "./recent-rows.ts";

export function splitProjects(rows: readonly RailRow[]) {
  const isProject = (row: RailRow) =>
    row.kind === "workspace" && row.workspaceKind === Project.name;
  const visible = rows.filter((row) => !isPinnedRow(row));
  return {
    projects: visible.filter(isProject),
    others: visible.filter((row) => !isProject(row)),
  };
}
