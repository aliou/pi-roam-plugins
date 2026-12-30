import assert from "node:assert/strict";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { it, type TestContext } from "node:test";
import { fileURLToPath } from "node:url";
import {
  BACKGROUND_CONTEXT as context,
  sessionOf,
} from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
  BROWSER_SKIP,
  DESKTOP,
  type OpenedPage,
  openPage,
  owner,
  targetPath,
  thingsStore,
} from "@earendil-works/pi-roam/v1/testing";
import {
  brief,
  CardHistory,
  evidence,
  handoff,
} from "../../../../test/fixtures/studio-card-history/contract.ts";

const activity = "button[data-transcript-activity]";
const steps = "[data-transcript-steps]";
const step = `${steps} [data-step=design]`;
const card = "button:has(> span > bdi)";
const inlineCard = `[data-transcript-scroller] ${card}`;
const shown = '[data-pane-body^="side:ad.studio.pane/"]:not([hidden])';
const viewer = `${shown} iframe`;
const editParameters = `${shown} button[aria-label="Parameters"]`;
const change = `${shown} button[title="Draft a change in chat"]`;
const parameters = `${shown} [role="dialog"][aria-label="Parameters"]`;
const width = `${parameters} input[type="number"]`;
const message = "[data-message][contenteditable]";
const history = `${shown} [role="dialog"][aria-label="Version history"]`;
const compare = `${history} li[data-viewed=true] > div > button`;
const back = `${shown} section > div > span + button:not([aria-haspopup])`;
const version = (number: number) =>
  `${shown} button[aria-label="Version history · v${number}"]`;
const element = (selector: string) =>
  `document.querySelector(${JSON.stringify(selector)})`;
const widthInput = element(width);
const webglSkip =
  BROWSER_SKIP ||
  (!process.env.STUDIO_CHROMIUM_BIN &&
    "Set CHROMIUM_BIN to run WebGL browser tests");

async function disableViewerWebgl(browser: OpenedPage["browser"]) {
  await browser.call("Page.addScriptToEvaluateOnNewDocument", {
    source: `if (window !== window.top) {
      const getContext = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
        return kind === "webgl2" ? null : getContext.call(this, kind, ...args);
      };
    }`,
  });
}

async function incrementWidth(browser: OpenedPage["browser"]) {
  await browser.click(width);
  for (const type of ["keyDown", "keyUp"]) {
    await browser.call("Input.dispatchKeyEvent", {
      type,
      key: "ArrowUp",
      code: "ArrowUp",
      windowsVirtualKeyCode: 38,
    });
  }
}

async function stagePlugins(workspace: string) {
  const copy = [
    "package.json",
    "plugins/ui",
    "plugins/studio",
    "test/fixtures/studio-card-history",
  ];
  const three = dirname(fileURLToPath(import.meta.resolve("three")));
  await Promise.all([
    ...copy.map((path) =>
      cp(
        resolve(import.meta.dirname, "../../../..", path),
        join(workspace, path),
        {
          recursive: true,
          filter: (entry) => basename(entry) !== "node_modules",
        },
      ),
    ),
    cp(resolve(three, ".."), join(workspace, "node_modules/three"), {
      recursive: true,
    }),
  ]);
  return [workspace, join(workspace, "test/fixtures/studio-card-history")];
}

async function openDesignSession(
  t: TestContext,
  withRevision = true,
  { duplicateTitle = false, repeatedParts = false } = {},
) {
  const staged = await mkdtemp(join(tmpdir(), "studio-browser-"));
  let page: OpenedPage | undefined;
  t.after(async () => {
    try {
      await page?.close(context);
    } finally {
      await rm(staged, { recursive: true, force: true });
    }
  });
  const plugins = await stagePlugins(staged);
  page = await openPage(
    {
      plugins,
      as: owner,
      viewport: DESKTOP,
    },
    context,
  );
  const { server, browser, as, origin } = page;
  const things = await thingsStore(server.host, context);
  const workspace = await things.makeWorkspace(
    {
      kind: SessionWorkspace.name,
      name: "Designs",
      workspace: things.pi,
      input: {},
      by: { kind: "person", person: as.person },
    },
    context,
  );
  const session = sessionOf(workspace);
  const publication = await server.host.root(async (ctx) => {
    const history = await ctx.get(CardHistory, { session });
    assert.ok(history.seed);
    return history.seed({ withRevision, duplicateTitle, repeatedParts }, ctx);
  }, context);
  const pane = ["ad.studio.pane", publication.artifact];
  const path = (piece: string[]) =>
    targetPath(
      [things.pi, workspace],
      { kind: "workspace", workspace },
      { kind: "app", app: CodingApp },
      piece,
    );
  await page.open(path([]));
  await browser.click('[data-ad-toggle-side][aria-expanded="false"]');
  const studio =
    '[...document.querySelectorAll("aside h3")].find(h => h.textContent === "Studio")';
  await browser.wait(studio);
  const libraryId = await browser.evaluate<string>(`${studio}.id`);
  return {
    browser,
    origin,
    pane,
    path,
    publication,
    server,
    openLatest: () =>
      browser.click(
        `section[aria-labelledby=${JSON.stringify(libraryId)}] button`,
      ),
  };
}

it("opens a stored call's published version from Transcript and Steps without losing the latest draft", {
  skip: BROWSER_SKIP,
}, async (t) => {
  const { browser, origin, pane, path, publication, server, openLatest } =
    await openDesignSession(t);
  await disableViewerWebgl(browser);
  await browser.evaluate(`window.addEventListener("message", (event) => {
    if (event.source === ${element(viewer)}?.contentWindow && event.data === "ad.studio.accepted")
      document.body.dataset.studioFrameAccepted = "true";
  })`);
  await openLatest();
  await browser.wait('document.body.dataset.studioFrameAccepted === "true"');
  await browser.click(editParameters);
  await browser.wait(`${widthInput}?.value === "6"`);
  const latest = await browser.evaluate("location.pathname");
  assert.equal(latest, new URL(path(["~side", ...pane]), origin).pathname);
  await incrementWidth(browser);
  await browser.wait(`${widthInput}?.value === "7"`);

  await browser.escape();
  await browser.wait(`document.activeElement === ${element(editParameters)}`);
  await browser.click(version(2));
  await browser.click(`${history} li:last-child button`);
  await browser.wait(element(version(1)));
  const canCompareFirst = await browser.evaluate(`!!${element(compare)}`);
  assert.equal(canCompareFirst, false);
  const browsing = await browser.evaluate("location.pathname");
  assert.equal(browsing, latest);
  await browser.click(back);
  await browser.wait(`document.activeElement === ${element(version(2))}`);
  await browser.click(editParameters);
  await browser.wait(`${widthInput}?.value === "7"`);

  async function expectPublished(task: string, number: number) {
    await browser.wait(element(version(number)));
    await browser.wait(element(viewer));
    const pinnedPath = path(["~side", ...pane, "revision", task]);
    const observed = await browser.evaluate("location.pathname");
    const canEdit = await browser.evaluate(`!!${element(editParameters)}`);
    const canChange = await browser.evaluate(`!!${element(change)}`);
    const backLabel = await browser.text(back);
    assert.equal(observed, new URL(pinnedPath, origin).pathname);
    assert.equal(canEdit, false);
    assert.equal(canChange, false);
    assert.equal(backLabel, "Back to editing");
  }

  await browser.wait(
    `document.querySelector(${JSON.stringify(inlineCard)})?.textContent === "SpacerStudio · 3D design"`,
  );
  const cards = await browser.evaluate(
    `document.querySelectorAll(${JSON.stringify(inlineCard)}).length`,
  );
  assert.equal(cards, 1);
  await browser.click(inlineCard);
  await expectPublished(publication.task, 1);

  await browser.click(activity);
  await browser.wait(`document.querySelector(${JSON.stringify(step)})`);
  const trigger = `${step} button[aria-expanded]`;
  const expanded = await browser.evaluate(
    `document.querySelector(${JSON.stringify(trigger)})?.getAttribute("aria-expanded")`,
  );
  if (expanded !== "true") await browser.click(trigger);
  const detail = `${step} ${card}`;
  await browser.wait(
    `document.querySelector(${JSON.stringify(detail)})?.textContent === "SpacerStudio · 3D design"`,
  );
  const words = await browser.text(step);
  assert.doesNotMatch(
    words,
    new RegExp(
      [brief, evidence, handoff, publication.artifact, "design_3d"].join("|"),
    ),
  );
  await browser.click(detail);
  await expectPublished(publication.task, 1);

  await browser.click(version(1));
  const closeHistory = `${history} button[aria-label="Close version history"]`;
  await browser.wait(`document.activeElement === ${element(closeHistory)}`);
  const viewed = await browser.text(`${history} button[aria-current]`);
  assert.equal(viewed, "Spacerv1");
  await browser.escape();
  await browser.wait(`document.activeElement === ${element(version(1))}`);
  await browser.click(version(1));
  const newest = `${history} li:first-child button`;
  await browser.wait(`${element(newest)}?.textContent.includes("4 → 6 mm")`);
  await browser.click(newest);
  await expectPublished("latest", 2);

  await browser.click(back);
  await browser.wait(element(editParameters));
  const returned = await browser.evaluate("location.pathname");
  assert.equal(returned, latest);
  const parametersOpen = await browser.evaluate(
    `${element(editParameters)}.getAttribute('aria-expanded') === 'true'`,
  );
  if (!parametersOpen) await browser.click(editParameters);
  await browser.wait(`${widthInput}?.value === "7"`);
  assert.deepEqual(server.errors, []);
  const unexpected = browser.errors.filter(
    (error) =>
      error !==
      "THREE.WebGLRenderer: THREE.WebGLRenderer: Error creating WebGL context.",
  );
  assert.deepEqual(unexpected, []);
});

for (const [placement, end] of [
  ["selected range", 8],
  ["caret in the middle", 5],
] as const) {
  it(`appends Change after the draft with a ${placement}, without sending`, {
    skip: BROWSER_SKIP,
  }, async (t) => {
    const { browser, openLatest } = await openDesignSession(t, false);
    const previous = "Keep the fit.";
    await openLatest();
    await browser.type(message, previous);
    await browser.evaluate(`(() => {
      const text = ${element(message)}.firstChild;
      document.getSelection().setBaseAndExtent(text, 5, text, ${end});
    })()`);
    await browser.click(change);

    const draft = await browser.text(message);
    assert.equal(
      draft.replace(/\s+/g, " ").trim(),
      `${previous} Revise the latest saved version of "Spacer" in Studio. I’m viewing v1. If the design title is ambiguous or v1 is no longer current, ask me before revising. Requested change:`,
    );
    const focused = await browser.evaluate(
      `document.activeElement === ${element(message)}`,
    );
    assert.equal(focused, true);
    const transcript = await browser.text("[data-transcript-scroller]");
    assert.doesNotMatch(transcript, /Requested change:/);
  });
}

it("keeps the previous wipe hidden while reopening the same comparison", {
  skip: webglSkip,
}, async (t) => {
  const session = await openDesignSession(t);
  const { browser } = session;
  const frame = await openActiveViewer(session);
  const slider =
    "document.querySelector('#cad-wipe:not([hidden]) [role=slider]')";
  const visible = `Boolean(${slider}?.getBoundingClientRect().width)`;
  const waitForDivider = (show: boolean) =>
    frame(`new Promise(resolve => {
      function check() {
        if (${visible} === ${show}) resolve();
        else requestAnimationFrame(check);
      }
      check();
    })`);
  await browser.click(version(2));
  await browser.wait(`${element(compare)}?.textContent === "Compare with v1"`);
  await browser.click(compare);
  await waitForDivider(true);
  const labels = await frame(
    "Array.from(document.querySelectorAll('#cad-wipe span'), label => label.textContent)",
  );
  assert.deepEqual(labels, ["v1", "v2"]);
  await browser.click(compare);
  await waitForDivider(false);

  await browser.evaluate(`(() => {
    const post = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function(...args) {
      if (!args[0]?.files) return post.apply(this, args);
      window.releaseCompile = () => {
        Worker.prototype.postMessage = post;
        post.apply(this, args);
      };
    };
  })()`);
  await browser.click(compare);
  await browser.wait("typeof window.releaseCompile === 'function'");
  const pending = await browser.text(shown);
  assert.match(pending, /Preparing comparison/);
  const stale = await frame(visible);
  assert.equal(stale, false);
  await browser.evaluate("window.releaseCompile()");
  await waitForDivider(true);
});

it("shows the saved revision when Apply finishes during a comparison", {
  skip: BROWSER_SKIP,
}, async (t) => {
  const { browser, openLatest } = await openDesignSession(t);
  await disableViewerWebgl(browser);
  await openLatest();
  await browser.click(version(2));
  await browser.wait(`${element(compare)}?.textContent === "Compare with v1"`);
  await browser.escape();
  await browser.click(editParameters);
  await browser.wait(`${widthInput}?.value === "6"`);
  await incrementWidth(browser);
  await browser.wait(`${widthInput}?.value === "7"`);
  const apply = `${parameters} button[title="Save these settings as a separate version."]`;
  await browser.wait(`${element(apply)} && !${element(apply)}.disabled`);

  await browser.evaluate(`(() => {
    const fetch = window.fetch;
    const send = WebSocket.prototype.send;
    const requests = [];
    window.fetch = function(input, init) {
      if ((init?.method ?? input?.method)?.toUpperCase() !== 'POST') return fetch.call(this, input, init);
      return new Promise(resolve => requests.push(() => resolve(fetch.call(this, input, init))));
    };
    WebSocket.prototype.send = function(data) { requests.push(() => send.call(this, data)); };
    window.releaseSave = () => {
      window.fetch = fetch;
      WebSocket.prototype.send = send;
      for (const request of requests) request();
    };
  })()`);
  await browser.click(apply);
  await browser.wait(`${element(shown)}.textContent.includes('Saving')`);
  await browser.click(version(2));
  await browser.click(compare);
  await browser.wait(`${element(compare)}?.textContent === "Exit comparison"`);
  await browser.evaluate("window.releaseSave()");

  await browser.wait(
    `document.activeElement === ${element(version(3))} && ${element(version(3))}`,
  );
  await browser.click(editParameters);
  await browser.wait(`${widthInput}?.value === "7"`);
});

it("keeps the saved base for Change while showing an unsaved parameter preview", {
  skip: BROWSER_SKIP,
}, async (t) => {
  const { browser, openLatest } = await openDesignSession(t);
  await disableViewerWebgl(browser);
  await openLatest();
  await browser.click(editParameters);
  await browser.wait(`${widthInput}?.value === "6"`);
  await incrementWidth(browser);
  await browser.wait(`${widthInput}?.value === "7"`);
  await browser.escape();
  await browser.wait(
    `${element(`${shown} [role="status"]`)}?.textContent === "Unsaved preview"`,
  );

  await browser.click(change);

  const draft = await browser.text(message);
  assert.equal(
    draft.replace(/\s+/g, " ").trim(),
    'Revise the latest saved version of "Spacer" in Studio. I’m viewing v2. If the design title is ambiguous or v2 is no longer current, ask me before revising. Use the saved parameters, not the unsaved preview. Requested change:',
  );
});

it("omits Change when chat is hidden and restores it when chat is shown", {
  skip: BROWSER_SKIP,
}, async (t) => {
  const { browser, openLatest } = await openDesignSession(t);
  await openLatest();
  await browser.wait(element(change));

  await browser.click('button[aria-label="Expand side view"]');
  await browser.wait(`!${element(change)}`);

  await browser.click('button[aria-label="Show chat"]');
  await browser.wait(element(change));
});

async function openActiveViewer({
  browser,
  openLatest,
}: Awaited<ReturnType<typeof openDesignSession>>) {
  const webgl = await browser.evaluate(
    `Boolean(document.createElement("canvas").getContext("webgl2"))`,
  );
  assert.equal(webgl, true, "The Studio test browser supports WebGL 2");
  await browser.evaluate(`window.addEventListener("message", (event) => {
    if (event.source === ${element(viewer)}?.contentWindow && event.data === "ad.studio.parts-ready")
      document.body.dataset.studioPartsReady = "true";
  })`);
  await openLatest();
  await browser.wait('document.body.dataset.studioPartsReady === "true"');
  const tree = await browser.call("Page.getFrameTree");
  const { frameTree } = tree as {
    frameTree: { childFrames?: { frame: { id: string; url: string } }[] };
  };
  const url = await browser.evaluate(`${element(viewer)}.src`);
  const child = frameTree.childFrames?.find(({ frame }) => frame.url === url);
  assert.ok(
    child,
    "Studio viewer frame is reachable; set CHROMIUM_BIN for the Studio test wrapper",
  );
  const world = await browser.call("Page.createIsolatedWorld", {
    frameId: child.frame.id,
  });
  const { executionContextId } = world as { executionContextId: number };
  return async (expression: string) => {
    const response = await browser.call("Runtime.evaluate", {
      expression,
      contextId: executionContextId,
      returnByValue: true,
      awaitPromise: true,
    });
    const answer = response as {
      result: { value: unknown };
      exceptionDetails?: unknown;
    };
    assert.equal(answer.exceptionDetails, undefined, expression);
    return answer.result.value;
  };
}

it("keeps Change from guessing between designs with the same title", {
  skip: BROWSER_SKIP,
}, async (t) => {
  const { browser, openLatest } = await openDesignSession(t, false, {
    duplicateTitle: true,
  });
  await disableViewerWebgl(browser);
  await openLatest();
  await browser.wait(element(change));
  await browser.type(message, "Keep the fit.");
  await browser.evaluate(`${element(change)}.click()`);
  const disabled = await browser.evaluate(`${element(change)}.disabled`);
  const reason = await browser.text(`${shown} [role=status]`);
  const draft = await browser.text(message);
  assert.equal(disabled, true);
  assert.equal(
    reason,
    "Same title on multiple designs. Specify which one in chat.",
  );
  assert.equal(draft, "Keep the fit.");
});

it("keeps Change from guessing between saved parts with the same name", {
  skip: webglSkip,
}, async (t) => {
  const session = await openDesignSession(t, false, {
    repeatedParts: true,
  });
  const { browser } = session;
  const frame = await openActiveViewer(session);
  await frame(`document.getElementById("parts-trigger").click();
    document.querySelector("#part-list button").click()`);
  await browser.wait(`${element(change)}?.disabled`);
  const reason = await browser.text(`${shown} [role=status]`);
  assert.equal(
    reason,
    "Same name on multiple parts. Specify which one in chat.",
  );
});

it("drafts Change for a unique selected part without exposing its ID", {
  skip: webglSkip,
}, async (t) => {
  const session = await openDesignSession(t);
  const { browser } = session;
  const frame = await openActiveViewer(session);
  await frame(`document.getElementById("parts-trigger").click();
    document.querySelector("#part-list button").click()`);
  await browser.click(change);
  const draft = await browser.text(message);
  assert.equal(
    draft.replace(/\s+/g, " ").trim(),
    'Revise the latest saved version of "Spacer" in Studio. I’m viewing v2. If the design title is ambiguous or v2 is no longer current, ask me before revising. Change only the selected part "Spacer". If that name is missing or not unique in the saved design, ask me instead. Requested change:',
  );
});

for (const theme of ["light", "dark"] as const) {
  it(`keeps the active viewer's menus closed until Parameters is dismissed (${theme})`, {
    skip: webglSkip,
  }, async (t) => {
    const session = await openDesignSession(t);
    const { browser } = session;
    await browser.colorScheme(theme);
    const frame = await openActiveViewer(session);
    await frame(`document.getElementById("parts-trigger").click();
      document.getElementById("open-parameters").click()`);
    await browser.wait(element(parameters));
    const blocked =
      await frame(`["views", "explode", "section", "display", "parts"].map((name) => {
      const trigger = document.getElementById(name + "-trigger");
      trigger.focus();
      trigger.click();
      return trigger.getAttribute("aria-expanded") === "false" &&
        document.activeElement !== trigger && document.getElementById(name + "-panel").hidden;
    })`);
    assert.deepEqual(blocked, [true, true, true, true, true]);

    await browser.escape();
    await browser.wait(`!${element(parameters)}`);
    const focused = await frame(`new Promise((resolve) => {
      const deadline = performance.now() + 1000;
      const check = () => {
        const id = document.activeElement?.id;
        if (id === "parts-trigger" || performance.now() >= deadline) resolve(id);
        else requestAnimationFrame(check);
      };
      check();
    })`);
    assert.equal(focused, "parts-trigger");
    const reopened = await frame(`(() => {
      document.getElementById("display-trigger").click();
      return !document.getElementById("display-panel").hidden;
    })()`);
    assert.equal(reopened, true);
  });
}

it("floats Parameters without resizing the viewer", {
  skip: BROWSER_SKIP,
}, async (t) => {
  const { browser, openLatest } = await openDesignSession(t);
  await disableViewerWebgl(browser);
  await openLatest();
  await browser.wait(element(viewer));
  const bounds = `${element(viewer)}.getBoundingClientRect().toJSON()`;
  const before = await browser.evaluate(bounds);

  await browser.click(editParameters);
  await browser.wait(element(parameters));

  const after = await browser.evaluate(bounds);
  assert.deepEqual(after, before);
});
