import assert from "node:assert/strict";
import { it } from "node:test";
import { browserLabel } from "../src/server/sign-in/browser-label.ts";

it("names the browser and the system", () => {
  const cases = [
    [
      "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1",
      "Safari · iPhone",
    ],
    [
      "Mozilla/5.0 (Linux; Android 16) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36",
      "Chrome · Android",
    ],
    ["curl/8.0", ""],
  ] as const;
  for (const [userAgent, label] of cases)
    assert.equal(browserLabel(userAgent), label);
  assert.equal(browserLabel(null), "");
});
