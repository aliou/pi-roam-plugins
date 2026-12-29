import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { browserLabel } from "../src/server/sign-in/browser-label.ts";

const CASES = [
  [
    "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1",
    "Safari · iPhone",
  ],
  [
    "Mozilla/5.0 (Linux; Android 16) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile/15E148 Safari/537.36",
    "Chrome · Android",
  ],
  ["curl/8.0", ""],
] as const;

describe("the label of the sign-in browser", () => {
  for (const [userAgent, label] of CASES) {
    it(`names ${label || "nothing"} for ${userAgent.split("/")[0]}`, () => {
      assert.equal(browserLabel(userAgent), label);
    });
  }

  it("names nothing without a user agent", () => {
    assert.equal(browserLabel(null), "");
  });
});
