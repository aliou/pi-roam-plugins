import assert from "node:assert/strict";
import { test } from "node:test";
import { setTimeout } from "node:timers/promises";
import { JSDOM } from "jsdom";
import { requireElement } from "../src/dom.ts";
import { TranscriptView } from "../src/render.ts";
import type { TranscriptEntry } from "../src/transcript.ts";

async function rendererWith(entries: TranscriptEntry[]) {
  const dom = new JSDOM("<main id=transcript></main>", {
    pretendToBeVisual: true,
  });
  const viewport = { scrollHeight: 2_000, clientHeight: 400, scrollTop: 0 };
  Object.defineProperty(dom.window.document, "scrollingElement", {
    value: viewport,
  });
  const renderer = new TranscriptView(
    requireElement(dom.window.document, "transcript"),
    () => {},
  );
  renderer.render(entries);
  return { renderer, dom, viewport };
}

test("sanitized Markdown renders through the shared view", async () => {
  const source =
    "**safe** [link](javascript:alert(1)) <img src=x onerror=alert(1)>";
  const entries: TranscriptEntry[] = [
    { id: "message-1", role: "assistant", text: source },
  ];
  const { dom, renderer } = await rendererWith(entries);
  const text = dom.window.document.querySelector(".text");
  assert.ok(text);
  assert.equal(text.querySelector("strong")?.textContent, "safe");
  assert.equal(text.querySelector("a")?.hasAttribute("href"), false);
  assert.equal(text.querySelector("img")?.hasAttribute("onerror"), false);
  renderer.dispose();
  dom.window.close();
});

test("the live run clock ticks and an abort replaces it with Stopped", async () => {
  const entries: TranscriptEntry[] = [
    {
      id: "command",
      role: "tool",
      title: "Run tests",
      text: "",
      status: "Error",
      timestamp: Date.now(),
    },
  ];
  const { dom, renderer } = await rendererWith(entries);
  try {
    renderer.render(entries, true);
    const root = dom.window.document;
    const meta = root.querySelector(".run-meta");
    assert.match(meta?.textContent ?? "", /0s$/);
    await setTimeout(1100);
    assert.match(meta?.textContent ?? "", /[1-9]\d*s$/);
    renderer.render(entries, false, undefined, "aborted");
    assert.equal(
      root.querySelector('[data-state="stopped"] .run-title')?.textContent,
      "Stopped",
    );
    renderer.render(entries, false, undefined, "provider");
    assert.equal(
      root.querySelector('[data-state="failed"] .run-title')?.textContent,
      "Run failed",
    );
  } finally {
    renderer.dispose();
    dom.window.close();
  }
});
