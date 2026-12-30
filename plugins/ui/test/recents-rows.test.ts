import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type {
  EpochMs,
  SelectionRow,
  WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
  isPinnedRow,
  railRow,
  recentRows,
} from "../src/web/rail/recent-rows.ts";
import { PINNED_MARK } from "../src/web/rail/selections.ts";

const [PARENT, PINNED_PROJECT, FIRST, SECOND] = [
  "parent",
  "pinned-project",
  "first",
  "second",
] as WorkspaceId[];

function row(
  workspace: WorkspaceId,
  overrides: Partial<SelectionRow<WorkspaceId>> = {},
): SelectionRow<WorkspaceId> {
  return {
    kind: SessionWorkspace.name,
    name: "Session",
    parent: PARENT,
    touchedAt: 0 as EpochMs,
    attention: "none",
    summary: null,
    marks: {},
    g: "",
    m1: false,
    n1: 0,
    s1: "",
    m2: false,
    n2: 0,
    s2: "",
    t: "",
    row: workspace,
    ...overrides,
  };
}

describe("recentRows", () => {
  it("maps every row, the newest activity first as it came", () => {
    const rows = [row(FIRST), row(SECOND)];
    assert.deepEqual(
      recentRows(rows, new Set()).map(({ workspace }) => workspace),
      [FIRST, SECOND],
    );
  });

  it("leaves a pinned session out", () => {
    const pinned = row(FIRST, { marks: { [PINNED_MARK]: true } });
    const other = row(SECOND);
    assert.deepEqual(
      recentRows([pinned, other], new Set()).map(({ workspace }) => workspace),
      [SECOND],
    );
  });

  it("leaves a pinned project's own sessions out", () => {
    const under = row(FIRST, { parent: PINNED_PROJECT });
    const other = row(SECOND);
    assert.deepEqual(
      recentRows([under, other], new Set([PINNED_PROJECT])).map(
        ({ workspace }) => workspace,
      ),
      [SECOND],
    );
  });

  it("keeps everything when the pinned list failed and names no project", () => {
    const rows = [row(FIRST), row(SECOND)];
    assert.equal(recentRows(rows, new Set()).length, 2);
  });
});

describe("isPinnedRow", () => {
  it("reads the pin mark off a present workspace row only", () => {
    const pinned = railRow(row(FIRST, { marks: { [PINNED_MARK]: true } }));
    assert.equal(isPinnedRow(pinned), true);
    const unpinned = railRow(row(FIRST));
    assert.equal(isPinnedRow(unpinned), false);
    const inert: RailRow = {
      kind: "workspace",
      workspace: FIRST,
      workspaceKind: SessionWorkspace.name,
      name: "Session",
      path: [FIRST],
      presence: { kind: "inert" },
      access: undefined,
    };
    assert.equal(isPinnedRow(inert), false);
  });
});

type RailRow = ReturnType<typeof recentRows>[number];
