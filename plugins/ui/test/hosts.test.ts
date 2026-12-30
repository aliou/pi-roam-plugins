import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  type SessionId,
  sessionOf,
  type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { machineAllows } from "../src/web/rail/hosts.ts";

const LAPTOP = "laptop" as MachineId;
const SERVER = "server" as MachineId;
const [FIRST, SECOND, UNKNOWN] = [
  "first",
  "second",
  "unknown",
] as WorkspaceId[];

function hostOf(): Map<SessionId, MachineId | null> {
  return new Map([[sessionOf(FIRST), LAPTOP]]);
}

describe("machineAllows", () => {
  it("keeps every session without a choice", () => {
    assert.equal(machineAllows(null, hostOf(), sessionOf(FIRST)), true);
    assert.equal(machineAllows(null, undefined, sessionOf(FIRST)), true);
  });

  it("keeps the chosen machine's session", () => {
    assert.equal(machineAllows(LAPTOP, hostOf(), sessionOf(FIRST)), true);
  });

  it("hides a session known to run on another machine", () => {
    assert.equal(machineAllows(SERVER, hostOf(), sessionOf(FIRST)), false);
  });

  it("keeps a session whose machine is still unknown, and one known to run on none", () => {
    const known = new Map([
      [sessionOf(FIRST), LAPTOP],
      [sessionOf(SECOND), null],
    ]);
    assert.equal(machineAllows(LAPTOP, known, sessionOf(UNKNOWN)), true);
    assert.equal(machineAllows(LAPTOP, known, sessionOf(SECOND)), false);
    assert.equal(machineAllows(LAPTOP, undefined, sessionOf(FIRST)), true);
  });
});
