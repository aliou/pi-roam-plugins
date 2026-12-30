import { Project } from "@earendil-works/pi-roam/v1/coding";
import type { RailRow } from "@earendil-works/pi-roam/v1/web/coding";

export function splitProjects(rows: readonly RailRow[]) {
  const isProject = (row: RailRow) =>
    row.kind === "workspace" && row.workspaceKind === Project.name;
  return {
    projects: rows.filter(isProject),
    others: rows.filter((row) => !isProject(row)),
  };
}
