import assert from "node:assert/strict";
import { it } from "node:test";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import type { RailRow } from "@earendil-works/pi-roam/v1/web/coding";
import { splitProjects } from "../src/web/rail/root-places.ts";

function place(workspaceKind: string): RailRow {
  return { kind: "workspace", workspaceKind } as RailRow;
}

it("keeps only projects apart from other kinds of places", () => {
  const project = place(Project.name);
  const team = place("example.teams.team");
  assert.deepEqual(splitProjects([team, project]), {
    projects: [project],
    others: [team],
  });
});
