import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Revision, Stack } from "@earendil-works/pi-roam/v1/vcs";
import {
  changedRange,
  countChanges,
} from "../src/web/side-items/view-items/changes.ts";

const BASE = { name: "main", revision: "base" };

function stack(base: Stack["base"], ...revisions: readonly string[]) {
  const parts: unknown = {
    base,
    revisions: revisions.map((revision) => ({
      revision,
      kind: (revision === "working"
        ? "working"
        : "commit") satisfies Revision["kind"],
    })),
  };
  return parts as Stack;
}

describe("the changes a session starts with", () => {
  it("takes what is not committed before the branch's commits", () => {
    assert.deepEqual(changedRange(stack(BASE, "working", "b", "a")), {
      from: "working",
      to: "working",
    });
  });

  it("takes every commit of a branch with nothing left to commit", () => {
    assert.deepEqual(changedRange(stack(BASE, "b", "a")), {
      from: "a",
      to: "b",
    });
  });

  it("has none on a branch level with its base", () => {
    assert.equal(changedRange(stack(BASE)), undefined);
  });

  it("leaves out the history of a repository without a base", () => {
    assert.equal(changedRange(stack(null, "b", "a")), undefined);
    assert.deepEqual(changedRange(stack(null, "working", "a")), {
      from: "working",
      to: "working",
    });
  });

  it("counts the files of new folders with the listed ones", () => {
    const file = { status: "modified", binary: false } as const;
    assert.deepEqual(
      countChanges({
        files: [
          { ...file, path: "a.ts", additions: 3, deletions: 1 },
          { ...file, path: "b.ts", additions: 2, deletions: 4 },
        ],
        folders: [{ path: "generated", files: 120 }],
        cut: false,
      }),
      { files: 122, additions: 5, deletions: 5 },
    );
  });
});
