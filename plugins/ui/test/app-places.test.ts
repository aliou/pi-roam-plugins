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
import { PINNED_MARK } from "../src/web/rail/selections.ts";

const NOTES = "example.notes.app" as ViewId;
const HOME = "example.home.app" as ViewId;
const [ROOT, PROJECT, NOTEBOOK, FIRST, SECOND] = [
  "root",
  "project",
  "notebook",
  "first",
  "second",
] as WorkspaceId[];

const coding = { opensWith: { kind: "app", app: CodingApp } } as const;
const notes = { opensWith: { kind: "app", app: NOTES } } as const;
const home = { opensWith: { kind: "app", app: HOME } } as const;
const unset = { opensWith: null } as const;

function row(
  workspace: WorkspaceId,
  workspaceKind: KindName,
  path: readonly WorkspaceId[],
  marks: Record<string, true> = {},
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
      marks,
    },
    access: undefined,
  };
}

describe("opensInCoding", () => {
  const registered = () => true;

  it("follows the deepest place that names an app", () => {
    assert.equal(opensInCoding([unset, coding, unset], registered), true);
    assert.equal(opensInCoding([unset, notes, unset], registered), false);
    assert.equal(opensInCoding([unset, notes, coding], registered), true);
  });

  it("passes over an app that is not installed", () => {
    const installed = (app: string) => app === CodingApp;
    assert.equal(opensInCoding([unset, notes], installed), true);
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

describe("under a Root that opens with another app", () => {
  const inCoding = new Map([
    [ROOT, opensInCoding([home], () => true)],
    [PROJECT, opensInCoding([home, unset], () => true)],
    [NOTEBOOK, opensInCoding([home, notes], () => true)],
  ]);

  it("keeps a project's session", () => {
    const session = row(FIRST, SessionWorkspace.name, [PROJECT, FIRST]);
    assert.deepEqual(codingRows([session], inCoding), [session]);
  });

  it("keeps a session directly at Root", () => {
    const session = row(FIRST, SessionWorkspace.name, [ROOT, FIRST]);
    assert.deepEqual(codingRows([session], inCoding), [session]);
  });

  it("keeps a pinned session at Root", () => {
    const pinned = row(FIRST, SessionWorkspace.name, [ROOT, FIRST], {
      [PINNED_MARK]: true,
    });
    assert.deepEqual(codingRows([pinned], inCoding), [pinned]);
  });

  it("keeps a pinned project", () => {
    const pinned = row(PROJECT, Project.name, [ROOT, PROJECT], {
      [PINNED_MARK]: true,
    });
    assert.deepEqual(codingRows([pinned], inCoding), [pinned]);
  });

  it("leaves out a session of another app's place", () => {
    const chat = row(FIRST, SessionWorkspace.name, [NOTEBOOK, FIRST]);
    assert.deepEqual(codingRows([chat], inCoding), []);
  });
});
