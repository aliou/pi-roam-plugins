import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type {
  EpochMs,
  KindName,
  ViewId,
  WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { CodingApp, Project } from "@earendil-works/pi-roam/v1/coding";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import type { RailRow } from "@earendil-works/pi-roam/v1/web/coding";
import {
  codingRows,
  opensInCoding,
  placesOf,
} from "../src/web/rail/app-places.ts";

const NOTES = "example.notes.app" as ViewId;
const [PROJECT, NOTEBOOK, FIRST, SECOND] = [
  "project",
  "notebook",
  "first",
  "second",
] as WorkspaceId[];

const coding = { opensWith: { kind: "app", app: CodingApp } } as const;
const notes = { opensWith: { kind: "app", app: NOTES } } as const;
const unset = { opensWith: null } as const;

function row(
  workspace: WorkspaceId,
  workspaceKind: KindName,
  path: readonly WorkspaceId[],
): RailRow {
  return {
    kind: "workspace",
    workspace,
    workspaceKind,
    name: "Row",
    path,
    presence: {
      kind: "present",
      touchedAt: 0 as EpochMs,
      attention: "none",
      summary: null,
      marks: {},
    },
    access: undefined,
  };
}

describe("opensInCoding", () => {
  const registered = () => true;

  it("follows the deepest place that names an app", () => {
    assert.equal(opensInCoding([coding, unset], registered), true);
    assert.equal(opensInCoding([coding, notes, unset], registered), false);
    assert.equal(opensInCoding([coding, notes, coding], registered), true);
  });

  it("passes over an app that is not installed", () => {
    const installed = (app: string) => app === CodingApp;
    assert.equal(opensInCoding([coding, notes], installed), true);
  });
});

describe("codingRows", () => {
  const session = row(FIRST, SessionWorkspace.name, [PROJECT, FIRST]);
  const note = row(SECOND, SessionWorkspace.name, [NOTEBOOK, SECOND]);
  const project = row(PROJECT, Project.name, [PROJECT]);

  it("leaves out sessions of a place another app opens", () => {
    const inCoding = new Map([
      [PROJECT, true],
      [NOTEBOOK, false],
    ]);
    assert.deepEqual(codingRows([session, note, project], inCoding), [
      session,
      project,
    ]);
  });

  it("holds a session back until its place is known", () => {
    assert.deepEqual(codingRows([session], new Map()), []);
  });

  it("asks about each place once", () => {
    assert.deepEqual(placesOf([session, note, project]), [PROJECT, NOTEBOOK]);
  });
});
