import assert from "node:assert/strict";
import test from "node:test";
import type { CallStatus } from "@earendil-works/pi-roam/v1/web/transcript";
import type { DesignDetails } from "../src/contract.ts";
import {
  designCardState,
  publishedTarget,
} from "../src/web/design-card/design-card-state.ts";
import { createThumbnailQueue } from "../src/web/design-card/thumbnail-queue.ts";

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

test("the confirmed latest design opens for editing", () => {
  const { publication } = details;
  assert.equal(
    publishedTarget(publication, [publication]),
    publication.artifact,
  );
});

test("a later revision does not change a historical card target", () => {
  const { publication } = details;
  const target = { artifact: publication.artifact, task: publication.task };
  const latest = { ...publication, task: "latest", version: 3 };
  assert.deepEqual(publishedTarget(target, [publication, latest]), target);
});

test("a revision absent from the library does not open Latest", () => {
  const { publication } = details;
  const target = { artifact: publication.artifact, task: publication.task };
  const other = {
    ...publication,
    artifact: "d0764c7f-17fd-45db-a283-41fb911c2351",
  };
  assert.deepEqual(publishedTarget(target, [other]), target);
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

test("two surfaces for the same revision share its in-flight and cached preview", async () => {
  const request = createThumbnailQueue<string>();
  const rendering = Promise.withResolvers<string>();
  const signal = new AbortController().signal;
  const first = request("before", () => rendering.promise, signal);
  const second = request("before", async () => "duplicate", signal);

  rendering.resolve("saved design");

  const shared = await Promise.all([first, second]);
  const cached = await request("before", async () => "rerendered", signal);
  assert.deepEqual(shared, ["saved design", "saved design"]);
  assert.equal(cached, "saved design");
});

function fillThumbnailQueue(
  request: ReturnType<typeof createThumbnailQueue<string>>,
) {
  const blocker = Promise.withResolvers<string>();
  const signal = new AbortController().signal;
  const occupants = Array.from({ length: 12 }, (_, index) =>
    request(`occupied-${index}`, () => blocker.promise, signal),
  );
  return { blocker, occupants, signal };
}

test("a visible card that arrives at capacity renders when a slot opens", async () => {
  const request = createThumbnailQueue<string>();
  const { blocker, occupants, signal } = fillThumbnailQueue(request);
  const preview = request("waiting", async () => "saved design", signal);

  blocker.resolve("first previews");

  const result = await preview;
  await Promise.all(occupants);
  assert.equal(result, "saved design");
});

test("a card that leaves while waiting for capacity does not render", async () => {
  const request = createThumbnailQueue<string>();
  const { blocker, occupants, signal } = fillThumbnailQueue(request);
  const offscreen = new AbortController();
  let renders = 0;
  const preview = request(
    "waiting",
    async () => `offscreen render ${++renders}`,
    offscreen.signal,
  );

  offscreen.abort();
  blocker.resolve("first previews");
  await Promise.all(occupants);
  const cancelled = await preview;
  const returned = await request("waiting", async () => "visible", signal);

  assert.equal(cancelled, null);
  assert.equal(returned, "visible");
  assert.equal(renders, 0);
});

test("a queued revision is not rendered once its card leaves the viewport", async () => {
  const request = createThumbnailQueue<string>();
  const blocker = Promise.withResolvers<string>();
  const signal = new AbortController().signal;
  const offscreen = new AbortController();
  const first = request("first", () => blocker.promise, signal);
  let rendered = 0;
  const queued = request(
    "queued",
    async () => `${++rendered}`,
    offscreen.signal,
  );

  offscreen.abort();
  blocker.resolve("first preview");

  const values = await Promise.all([first, queued]);
  assert.deepEqual(values, ["first preview", null]);
  assert.equal(rendered, 0);
});

test("leaving one of two visible surfaces does not cancel their shared preview", async () => {
  const request = createThumbnailQueue<string>();
  const rendering = Promise.withResolvers<string>();
  const first = new AbortController();
  const second = new AbortController();
  const left = request(
    "same",
    async (signal) => {
      await rendering.promise;
      signal.throwIfAborted();
      return "design";
    },
    first.signal,
  );
  const right = request("same", async () => "not shared", second.signal);

  first.abort();
  rendering.resolve("design");

  const values = await Promise.all([left, right]);
  assert.deepEqual(values, [null, "design"]);
});

test("an abandoned render cannot populate the cache", async () => {
  const request = createThumbnailQueue<string>();
  const rendering = Promise.withResolvers<string>();
  const offscreen = new AbortController();
  const pending = request("saved", () => rendering.promise, offscreen.signal);

  offscreen.abort();
  rendering.resolve("stale render");
  const next = request(
    "saved",
    async () => "second render",
    new AbortController().signal,
  );

  const values = await Promise.all([pending, next]);
  assert.deepEqual(values, [null, "second render"]);
});
