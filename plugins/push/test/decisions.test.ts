import assert from "node:assert/strict";
import { it } from "node:test";
import { epochNow } from "@earendil-works/pi-roam/v1";
import { ReadAt } from "@earendil-works/pi-roam/v1/sessions";
import { ids, ROOT_CONVERSATION } from "@earendil-works/pi-roam/v1/testing";
import {
  allowed,
  answerDecision,
  changesOf,
  payloadOf,
} from "../src/server/decisions.ts";

it("a new final answer is eligible only while it is current, unread and idle", () => {
  const answeredAt = epochNow();
  const row = {
    row: ids.session("test-session"),
    name: "Task",
    touchedAt: answeredAt,
    summary: { run: "idle", busy: 0, answeredAt, main: ROOT_CONVERSATION },
    marks: {},
  };
  assert.deepEqual(
    changesOf(undefined, row).map(({ event }) => event),
    ["done"],
  );
  assert.equal(changesOf({ run: "idle", answeredAt }, row).length, 0);
  assert.equal(answerDecision(row, answeredAt), "send");
  assert.equal(
    answerDecision(
      { ...row, marks: { [ReadAt.name]: answeredAt } },
      answeredAt,
    ),
    "drop",
  );
  assert.equal(
    answerDecision(
      { ...row, summary: { ...row.summary, run: "busy", busy: 1 } },
      answeredAt,
    ),
    "wait",
  );
});

it("custom levels filter events and previews do not include question text when disabled", () => {
  const events = {
    done: false,
    "needs-you": true,
    blocked: false,
    stopped: true,
  };
  assert.equal(allowed({ level: "custom", events }, "done"), false);
  assert.equal(allowed({ level: "custom", events }, "needs-you"), true);
  assert.equal(allowed({ level: "most", events }, "stopped"), false);
  assert.equal(allowed({ level: "off", events }, "needs-you"), false);
  const notice = {
    event: "needs-you",
    session: "session",
    request: "request",
    title: "Task",
    detail: "Proceed?",
    at: 0,
  } as const;
  assert.deepEqual(payloadOf(notice, false), {
    aps: {
      alert: { title: "Task", body: "Asked you a question" },
      sound: "default",
      "thread-id": "session",
    },
    roam: { event: "needs-you", session: "session", request: "request" },
  });
  assert.equal(payloadOf(notice, true).aps.alert.body, "Proceed?");
});

it("non-question requests use neutral copy even with previews off", () => {
  const notice = {
    event: "needs-you",
    session: "",
    request: "request",
    title: "Workspace",
    detail: "",
    at: 0,
  } as const;
  assert.equal(payloadOf(notice, false).aps.alert.body, "Needs your answer");
});
