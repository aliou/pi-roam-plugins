import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  completionPath,
  expandHome,
  parseCompletion,
} from "../src/completion.ts";

const HOME = "/home/ada";

describe("where the completion file is", () => {
  it("uses the coding agent's default when nothing is configured", () => {
    assert.equal(
      completionPath("", HOME),
      "/home/ada/.pi/agent/settings/completion.json",
    );
  });

  it("uses the configured path, its ~ that machine's home", () => {
    assert.equal(
      completionPath("~/dots/pi/completion.json", HOME),
      "/home/ada/dots/pi/completion.json",
    );
  });

  it("keeps a full path as given", () => {
    assert.equal(
      completionPath("/etc/pi/completion.json", HOME),
      "/etc/pi/completion.json",
    );
  });

  it("takes one path for all machines: ~ means each machine's own home", () => {
    assert.equal(expandHome("~/skills", "/home/ada"), "/home/ada/skills");
    assert.equal(expandHome("~/skills", "/Users/ada"), "/Users/ada/skills");
  });
});

describe("the completion file's config", () => {
  it("reads skillsRoots with their labels and pinned folders", () => {
    assert.deepEqual(
      parseCompletion(
        JSON.stringify({
          skillsRoots: [{ path: "~/skills", label: "personal" }],
          pinned: ["~/pinned/pdf"],
        }),
      ),
      {
        kind: "config",
        config: {
          roots: [{ path: "~/skills", label: "personal" }],
          pinned: ["~/pinned/pdf"],
        },
      },
    );
  });

  it("reads neither field as none", () => {
    assert.deepEqual(parseCompletion("{}"), {
      kind: "config",
      config: { roots: [], pinned: [] },
    });
  });

  it("refuses text that is not JSON", () => {
    assert.deepEqual(parseCompletion("{nope"), {
      kind: "invalid",
      why: "json",
    });
  });

  it("refuses a JSON value that is not an object", () => {
    assert.deepEqual(parseCompletion("[]"), { kind: "invalid", why: "json" });
  });

  it("refuses skillsRoots that is not a list of { path, label }", () => {
    assert.deepEqual(
      parseCompletion(JSON.stringify({ skillsRoots: ["~/skills"] })),
      { kind: "invalid", why: "skillsRoots" },
    );
    assert.deepEqual(
      parseCompletion(JSON.stringify({ skillsRoots: [{ path: "~/skills" }] })),
      { kind: "invalid", why: "skillsRoots" },
    );
    assert.deepEqual(
      parseCompletion(
        JSON.stringify({ skillsRoots: [{ path: " ", label: "personal" }] }),
      ),
      { kind: "invalid", why: "skillsRoots" },
    );
  });

  it("refuses pinned that is not a list of folder paths", () => {
    assert.deepEqual(parseCompletion(JSON.stringify({ pinned: [3] })), {
      kind: "invalid",
      why: "pinned",
    });
  });

  it("ignores fields it does not read", () => {
    assert.deepEqual(parseCompletion(JSON.stringify({ other: true })), {
      kind: "config",
      config: { roots: [], pinned: [] },
    });
  });
});
