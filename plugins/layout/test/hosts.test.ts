import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { sessionOf, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import type { RailRow } from "@earendil-works/pi-roam/v1/web/coding";
import { groupsByHost, type Hosts, runsOn } from "../src/web/rail/hosts.ts";

const LAPTOP = "laptop" as MachineId;
const SERVER = "server" as MachineId;
const [FIRST, SECOND, THIRD] = ["first", "second", "third"] as WorkspaceId[];

function row(workspace: WorkspaceId | undefined): RailRow {
  return { workspace } as RailRow;
}

function hosts(choice: Hosts["choice"]): Hosts {
  return {
    machines: [
      { machine: LAPTOP, name: "Laptop" },
      { machine: SERVER, name: "Server" },
    ],
    choice,
    choose: () => {},
    hostOf: new Map([
      [sessionOf(FIRST as WorkspaceId), LAPTOP],
      [sessionOf(SECOND as WorkspaceId), SERVER],
    ]),
    tell: () => {},
  };
}

describe("sessions by host", () => {
  const rows = [FIRST, SECOND, THIRD].map(row);

  it("keeps one group without a name until grouping is on", () => {
    const ungrouped = [{ key: "none", host: undefined, rows }];
    assert.deepEqual(groupsByHost(rows, undefined), ungrouped);
    assert.deepEqual(
      groupsByHost(rows, hosts({ only: null, grouped: false })),
      ungrouped,
    );
  });

  it("names each host's group, and leaves an unknown host without a name", () => {
    const groups = groupsByHost(rows, hosts({ only: null, grouped: true }));
    assert.deepEqual(
      groups.map(({ host, rows: grouped }) => [host?.name, grouped.length]),
      [
        ["Laptop", 1],
        ["Server", 1],
        [undefined, 1],
      ],
    );
  });

  it("shows only the chosen host's sessions", () => {
    const chosen = hosts({ only: SERVER, grouped: false });
    const shown = rows.filter(({ workspace }) => runsOn(chosen, workspace));
    assert.deepEqual(
      shown.map(({ workspace }) => workspace),
      [SECOND],
    );
  });
});
