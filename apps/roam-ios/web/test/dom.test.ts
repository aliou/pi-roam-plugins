import assert from "node:assert/strict";
import { test } from "node:test";
import { setTimeout } from "node:timers/promises";
import type { SessionId } from "@earendil-works/pi-roam/v1";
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

test("only an unselected session mention navigates, without showing message actions", () => {
  const dom = new JSDOM("<main id=transcript></main>", {
    pretendToBeVisual: true,
  });
  const document = dom.window.document;
  const visits: string[] = [];
  const renderer = new TranscriptView(
    requireElement(document, "transcript"),
    () => {},
    undefined,
    undefined,
    (id) => visits.push(id),
  );
  renderer.render([
    {
      id: "mentions",
      role: "user",
      text: "@Other and @session.ts",
      mentions: [
        { label: "Other", at: 0, end: 6, session: "other" as SessionId },
        { label: "session.ts", at: 11, end: 22 },
      ],
    },
  ]);
  const link = document.querySelector("a");
  assert.ok(link);
  assert.equal(document.querySelectorAll("a, button").length, 1);
  assert.equal(link.parentElement?.textContent, "@Other and @session.ts");
  const selection = dom.window.getSelection();
  assert.ok(selection);
  selection.selectAllChildren(link);
  link.click();
  assert.deepEqual(visits, []);
  assert.equal(selection.toString(), "@Other");
  selection.removeAllRanges();
  link.click();
  assert.deepEqual(visits, ["other"]);
  assert.equal(document.querySelector(".message-actions"), null);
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

test("each run opens its steps and tapping a message offers Copy and Quote", () => {
  const dom = new JSDOM("<main id=transcript></main>");
  const runs: string[][] = [];
  const actions: string[][] = [];
  const renderer = new TranscriptView(
    requireElement(dom.window.document, "transcript"),
    () => {},
    (action, text) => actions.push([action, text]),
    (_title, _detail, entries) => runs.push(entries.map(({ id }) => id)),
  );
  Object.defineProperty(dom.window.document.body, "scrollHeight", {
    value: 10_000,
  });
  renderer.render([
    { id: "a", role: "reasoning", text: "Reasoning" },
    { id: "b", role: "tool", text: "Result", title: "Read" },
    { id: "c", role: "assistant", text: "An **answer**" },
  ]);
  const document = dom.window.document;
  const lines = document.querySelectorAll<HTMLButtonElement>(".run-line");
  assert.equal(lines.length, 1);
  lines[0]?.click();
  assert.deepEqual(runs, [["a", "b"]]);
  assert.equal(document.querySelector("details"), null);
  assert.equal(document.querySelector(".role"), null);
  document.querySelector<HTMLElement>(".message .text")?.click();
  const buttons = Array.from(
    document.querySelectorAll<HTMLButtonElement>(".message-actions button"),
  );
  assert.deepEqual(
    buttons.map((button) => button.getAttribute("aria-label")),
    ["Copy", "Quote"],
  );
  assert.deepEqual(
    buttons.map(({ textContent }) => textContent),
    ["", ""],
  );
  buttons[1]?.click();
  assert.deepEqual(actions, [["quote", "An answer\n"]]);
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

test("the current run stays working between tools and while streaming text", async () => {
  const entries: TranscriptEntry[] = [
    { id: "old", role: "tool", text: "", status: "Done" },
    { id: "user", role: "user", text: "Check the build" },
    { id: "read", role: "tool", title: "Read", text: "", status: "Done" },
    { id: "test", role: "tool", title: "Test", text: "", status: "Done" },
    { id: "answer", role: "assistant", text: "The build…" },
  ];
  const { dom, renderer } = await rendererWith(entries);
  const states = () =>
    Array.from(
      dom.window.document.querySelectorAll<HTMLElement>(".run-line"),
      (line) => [
        line.dataset.state,
        line.querySelector(".run-title")?.textContent,
      ],
    );
  renderer.render(entries, true);
  assert.deepEqual(states(), [
    ["idle", "Used a tool"],
    ["working", "Working"],
  ]);
  renderer.render(entries, false);
  assert.deepEqual(states(), [
    ["idle", "Used a tool"],
    ["idle", "Used 2 tools"],
  ]);
  renderer.dispose();
  dom.window.close();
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
