import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { EpochMs } from "@earendil-works/pi-roam/v1";
import { sessionOf, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import type { RailRow } from "@earendil-works/pi-roam/v1/web/coding";
import type { Hosts } from "../src/web/rail/hosts.ts";
import {
  activityFloor,
  DEFAULT_CHOICES,
  dateKeyOf,
  groupRecents,
  matches,
} from "../src/web/rail/recents-choices.ts";

const DAY = 24 * 60 * 60 * 1000;
const LAPTOP = "laptop" as MachineId;
const SERVER = "server" as MachineId;
const [FIRST, SECOND, THIRD] = ["first", "second", "third"] as WorkspaceId[];

const NOW = new Date(2026, 0, 15, 12, 0).getTime();
const MIDNIGHT = new Date(2026, 0, 15, 0, 0).getTime();

function session(
  workspace: WorkspaceId,
  touchedAt: number,
  attention: "failed" | "none" | "working" = "none",
): RailRow {
  return {
    kind: "workspace",
    workspace,
    workspaceKind: SessionWorkspace.name,
    name: "Session",
    path: [workspace],
    presence: {
      kind: "present",
      touchedAt: touchedAt as EpochMs,
      attention,
      summary: null,
      marks: {},
    },
    access: undefined,
  };
}

function hosts(
  hostOf: ReadonlyMap<ReturnType<typeof sessionOf>, MachineId | null>,
): Hosts {
  return {
    machines: [
      { machine: LAPTOP, name: "Laptop" },
      { machine: SERVER, name: "Server" },
    ],
    hostOf,
    tell: () => {},
  };
}

describe("activityFloor", () => {
  it("draws each choice's window back from now", () => {
    assert.equal(activityFloor("day1", NOW), NOW - DAY);
    assert.equal(activityFloor("day3", NOW), NOW - 3 * DAY);
    assert.equal(activityFloor("day7", NOW), NOW - 7 * DAY);
  });
});

describe("dateKeyOf", () => {
  it("reads today from today's own calendar day", () => {
    assert.equal(dateKeyOf(MIDNIGHT, NOW), "today");
    assert.equal(dateKeyOf(NOW, NOW), "today");
  });

  it("reads yesterday from the whole day before today", () => {
    assert.equal(dateKeyOf(MIDNIGHT - 1, NOW), "yesterday");
    assert.equal(dateKeyOf(MIDNIGHT - DAY, NOW), "yesterday");
  });

  it("reads previous 7 days from the seven days before yesterday", () => {
    assert.equal(dateKeyOf(MIDNIGHT - DAY - 1, NOW), "previous7");
    assert.equal(dateKeyOf(MIDNIGHT - 8 * DAY, NOW), "previous7");
  });

  it("reads older from anything before that", () => {
    assert.equal(dateKeyOf(MIDNIGHT - 8 * DAY - 1, NOW), "older");
  });
});

describe("matches", () => {
  const machine = hosts(new Map([[sessionOf(FIRST), LAPTOP]]));

  it("keeps every loaded row at the default choices", () => {
    const rows = [session(FIRST, NOW), session(SECOND, 0)];
    for (const row of rows) {
      assert.equal(matches(row, DEFAULT_CHOICES, machine, NOW), true);
    }
  });

  it("applies the activity window to the row's activity", () => {
    const choices = { ...DEFAULT_CHOICES, activity: "day1" } as const;
    assert.equal(
      matches(session(FIRST, NOW - 1000), choices, machine, NOW),
      true,
    );
    assert.equal(
      matches(session(FIRST, NOW - 2 * DAY), choices, machine, NOW),
      false,
    );
  });

  it("keeps a session whose machine is unknown, hides one known elsewhere", () => {
    const choices = { ...DEFAULT_CHOICES, machine: LAPTOP } as const;
    assert.equal(matches(session(FIRST, NOW), choices, machine, NOW), true);
    assert.equal(matches(session(SECOND, NOW), choices, machine, NOW), true);
    const other = hosts(new Map([[sessionOf(THIRD), SERVER]]));
    assert.equal(matches(session(THIRD, NOW), choices, other, NOW), false);
  });
});

describe("groupRecents", () => {
  it("makes one group without grouping", () => {
    const rows = [session(FIRST, NOW)];
    assert.deepEqual(groupRecents(rows, DEFAULT_CHOICES, undefined, NOW), [
      { kind: "none", key: "none", rows },
    ]);
  });

  it("groups by state in a fixed order, empty states left out", () => {
    const working = session(FIRST, NOW, "working");
    const failed = session(SECOND, NOW, "failed");
    const idle = session(THIRD, NOW);
    const groups = groupRecents(
      [idle, working, failed],
      { ...DEFAULT_CHOICES, groupBy: "state" },
      undefined,
      NOW,
    );
    assert.deepEqual(
      groups.map(({ key }) => key),
      ["working", "failed", "idle"],
    );
    assert.deepEqual(groups[0]?.rows, [working]);
  });

  it("groups by date, the date groups in date order", () => {
    const today = session(FIRST, NOW);
    const yesterday = session(SECOND, MIDNIGHT - 1);
    const older = session(THIRD, 0);
    const groups = groupRecents(
      [older, today, yesterday],
      { ...DEFAULT_CHOICES, groupBy: "date" },
      undefined,
      NOW,
    );
    assert.deepEqual(
      groups.map(({ key }) => key),
      ["today", "yesterday", "older"],
    );
  });

  it("groups by machine in the machines' own order, the unknown last", () => {
    const laptop = session(FIRST, NOW);
    const unknown = session(SECOND, NOW);
    const server = session(THIRD, NOW);
    const groups = groupRecents(
      [server, unknown, laptop],
      { ...DEFAULT_CHOICES, groupBy: "machine" },
      hosts(
        new Map([
          [sessionOf(FIRST), LAPTOP],
          [sessionOf(THIRD), SERVER],
        ]),
      ),
      NOW,
    );
    assert.deepEqual(
      groups.map(({ kind, key, name }) => ({ kind, key, name })),
      [
        { kind: "machine", key: LAPTOP, name: "Laptop" },
        { kind: "machine", key: SERVER, name: "Server" },
        { kind: "machine", key: "none", name: undefined },
      ],
    );
  });
});
