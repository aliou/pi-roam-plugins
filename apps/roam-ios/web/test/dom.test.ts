import assert from "node:assert/strict";
import { test } from "node:test";
import { JSDOM } from "jsdom";
import { requireElement } from "../src/dom.ts";
import { conversationFixture } from "../src/fixtures.ts";
import { TranscriptView } from "../src/render.ts";
import { messagesOf, type TranscriptEntry } from "../src/transcript.ts";

async function rendererWith(entries: TranscriptEntry[]) {
  const dom = new JSDOM("<main id=transcript></main>", {
    pretendToBeVisual: true,
  });
  Object.defineProperties(dom.window, {
    scrollY: { value: 0, writable: true },
    innerHeight: { value: 400, writable: true },
  });
  Object.defineProperty(dom.window.document.body, "scrollHeight", {
    value: 2_000,
    configurable: true,
  });
  let frameId = 0;
  const scrolled: number[] = [];
  dom.window.requestAnimationFrame = (callback: FrameRequestCallback) => {
    callback(0);
    frameId++;
    return frameId;
  };
  dom.window.scrollTo = ((options?: ScrollToOptions) => {
    scrolled.push(options?.top ?? 0);
  }) as typeof dom.window.scrollTo;
  const renderer = new TranscriptView(
    requireElement(dom.window.document, "transcript"),
    () => {},
  );
  renderer.render(entries);
  return { renderer, dom, scrolled };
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

test("tool details remain expanded when the transcript is rendered again", async () => {
  const { dom, renderer } = await rendererWith(
    messagesOf(conversationFixture()),
  );
  const before = dom.window.document.querySelector<HTMLDetailsElement>(
    "details[data-activity=fixture-render-error]",
  );
  assert.ok(before);
  before.open = true;
  before.dispatchEvent(new dom.window.Event("toggle"));
  renderer.render(messagesOf(conversationFixture()));
  const after = dom.window.document.querySelector<HTMLDetailsElement>(
    "details[data-activity=fixture-render-error]",
  );
  assert.ok(after);
  assert.equal(after.open, true);
  assert.match(after.textContent ?? "", /Command exited with code 1/);
  renderer.dispose();
  dom.window.close();
});

test("only a reader near the latest entry is followed", async () => {
  const { renderer, scrolled } = await rendererWith([]);
  assert.deepEqual(scrolled, []);
  const longText = "paragraph\n\n".repeat(100);
  renderer.render([{ id: "latest", role: "assistant", text: longText }]);
  assert.deepEqual(scrolled, []);
  renderer.dispose();
});

test("a reader at the bottom follows new work", async () => {
  const { renderer, scrolled, dom } = await rendererWith([]);
  Object.defineProperty(dom.window, "scrollY", {
    value: 1_600,
    writable: true,
  });
  renderer.render([{ id: "latest", role: "assistant", text: "Answer" }]);
  assert.deepEqual(scrolled, [2_000]);
  renderer.dispose();
  dom.window.close();
});
