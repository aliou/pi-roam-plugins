import assert from "node:assert/strict";
import { it } from "node:test";
import type {
  EpochMs,
  KindName,
  WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import type { RailRow } from "@earendil-works/pi-roam/v1/web/coding";
import { splitProjects } from "../src/web/rail/root-places.ts";

const PINNED = "pi.coding.pinned";
const [TEAM, PROJECT, PINNED_PROJECT] = [
  "team",
  "project",
  "pinned-project",
] as WorkspaceId[];

function place(
  workspace: WorkspaceId,
  workspaceKind: KindName,
  pinned: boolean,
): RailRow {
  return {
    kind: "workspace",
    workspace,
    workspaceKind,
    name: "Place",
    path: [workspace],
    presence: {
      kind: "present",
      touchedAt: 0 as EpochMs,
      attention: "none",
      summary: null,
      marks: pinned ? { [PINNED]: true } : {},
    },
    access: undefined,
  };
}

it("keeps only projects apart from other kinds of places", () => {
  const team = place(TEAM, "example.teams.team" as KindName, false);
  const project = place(PROJECT, Project.name, false);
  assert.deepEqual(splitProjects([team, project]), {
    projects: [project],
    others: [team],
  });
});

it("leaves a pinned project out of both sections", () => {
  const pinned = place(PINNED_PROJECT, Project.name, true);
  const project = place(PROJECT, Project.name, false);
  assert.deepEqual(splitProjects([pinned, project]), {
    projects: [project],
    others: [],
  });
});
