import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { sessionStatus } from "../src/web/rail/recents-choices.ts";

function row(
  attention: "failed" | "needs-you" | "none" | "working",
  summary: Record<string, unknown> | null,
  marks: Record<string, unknown> = {},
) {
  return { attention, summary, marks } as Parameters<typeof sessionStatus>[0];
}

describe("sessionStatus", () => {
  it("reads stopped from the run's own end, before the mark's rule", () => {
    assert.equal(sessionStatus(row("working", { run: "stopped" })), "stopped");
    assert.equal(
      sessionStatus(row("failed", { reason: "aborted" })),
      "stopped",
    );
  });

  it("reads failed from the attention, when the reason is no abort", () => {
    assert.equal(sessionStatus(row("failed", { reason: "crashed" })), "failed");
    assert.equal(sessionStatus(row("failed", null)), "failed");
  });

  it("reads working from the attention", () => {
    assert.equal(sessionStatus(row("working", null)), "working");
  });

  it("reads unread while the read mark is before the newest answer", () => {
    assert.equal(
      sessionStatus(
        row("none", { answeredAt: 10 }, { "pi.sessions.read-at": 5 }),
      ),
      "unread",
    );
  });

  it("reads idle once read, and with neither mark nor summary", () => {
    assert.equal(
      sessionStatus(
        row("none", { answeredAt: 10 }, { "pi.sessions.read-at": 10 }),
      ),
      "idle",
    );
    assert.equal(sessionStatus(row("none", null)), "idle");
  });
});
