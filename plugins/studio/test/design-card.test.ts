import assert from "node:assert/strict";
import test from "node:test";
import type { CallStatus } from "@earendil-works/pi-roam/v1/web/transcript";
import type { DesignDetails } from "../src/contract.ts";
import { designCardState } from "../src/web/design-card/design-card-state.ts";

const details = {
  conversationId: 2,
  publication: {
    artifact: "d18bbce8-a181-4d54-ae06-9da297ba1028",
    version: 2,
    title: "Spacer",
    task: "publisher",
  },
} satisfies DesignDetails;

test("a stored result opens the exact published revision", () => {
  assert.deepEqual(designCardState({ status: "done", details }), {
    kind: "ready",
    target: { artifact: details.publication.artifact, task: "publisher" },
    title: "Spacer",
  });
});

test("a completed request without a publication has nothing to open", () => {
  assert.deepEqual(
    designCardState({
      status: "done",
      details: { ...details, publication: null },
    }),
    { kind: "notPublished" },
  );
});

test("a stored call without publication metadata does not guess which design to open", () => {
  assert.deepEqual(
    designCardState({ status: "done", details: { conversationId: 2 } }),
    { kind: "unavailable" },
  );
});

test("malformed stored publication metadata does not produce an open target", () => {
  assert.deepEqual(
    designCardState({
      status: "done",
      details: { ...details, publication: { artifact: "designer" } },
    }),
    { kind: "unavailable" },
  );
});

test("a publication without a task does not fall back to Latest", () => {
  assert.deepEqual(
    designCardState({
      status: "done",
      details: {
        ...details,
        publication: { ...details.publication, task: "" },
      },
    }),
    { kind: "unavailable" },
  );
});

for (const [status, kind] of [
  ["pending", "working"],
  ["running", "working"],
  ["parked", "working"],
  ["error", "failed"],
  ["interrupted", "interrupted"],
  ["cancelled", "cancelled"],
] satisfies [CallStatus, string][]) {
  test(`a ${status} call does not treat live details as a publication`, () => {
    assert.deepEqual(designCardState({ status, details }), { kind });
  });
}
