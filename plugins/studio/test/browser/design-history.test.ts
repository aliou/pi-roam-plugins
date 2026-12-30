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
  type CardRevision,
  evidence,
  handoff,
} from "../../../../test/fixtures/studio-card-history/contract.ts";

const activity = "button[data-transcript-activity]";
const steps = "[data-transcript-steps]";
const step = `${steps} [data-step=design]`;
const showSide = '[data-ad-toggle-side][aria-expanded="false"]';
const hideSide = '[data-ad-toggle-side][aria-expanded="true"]';
const card = "button:has(> span > bdi)";
const inlineCard = `[data-transcript-scroller] ${card}`;
const studioPane = '[data-pane-body^="side:ad.studio.pane/"]';
const shown = `${studioPane}:not([hidden])`;
const viewer = `${shown} iframe`;
const editParameters = `${shown} button[aria-label="Parameters"]`;
const parameters = `${shown} [role="dialog"][aria-label="Parameters"]`;
const width = `${parameters} input[type="number"]`;
const history = '[role="menu"][aria-label="Version history"]';
const compare = `${history} [role="menuitem"][aria-label^="Compare with "]`;
const exitComparison = `${shown} button[aria-label="Exit comparison"]`;
const latestChoice = `${history} [role="menuitem"][aria-label^="Latest · "]`;
const revisionChoice = (number: number) =>
  `${history} [role="menuitem"][aria-label="v${number}"]`;
const version = (number: number) =>
  `${shown} button[aria-label="Version history · v${number}"]`;
const apply = `${parameters} button[title="Save these settings as a separate version."]`;
const exportMenu = '[role="menu"][aria-label="Export"]';
const element = (selector: string) =>
  `document.querySelector(${JSON.stringify(selector)})`;
const widthInput = element(width);
const webglSkip =
  BROWSER_SKIP ||
  (!process.env.STUDIO_CHROMIUM_BIN &&
    "Set CHROMIUM_BIN to run WebGL browser tests");

async function settleSplit(browser: OpenedPage["browser"], target: string) {
  await browser.wait(`(() => {
    const side = ${target}?.closest("aside");
    const split = side?.parentElement;
    return split?.matches('[data-ad-ui][data-side="open"]') &&
      split.getAnimations().length === 0 && side.getAnimations().length === 0;
  })()`);
}

async function viewerBounds(browser: OpenedPage["browser"]) {
  const frame = element(viewer);
  await settleSplit(browser, frame);
  return browser.evaluate(`${frame}.getBoundingClientRect().toJSON()`);
}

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
  await press(browser, "ArrowUp", 38);
}

async function press(
  browser: OpenedPage["browser"],
  key: string,
  code: number,
) {
  for (const type of ["keyDown", "keyUp"]) {
    await browser.call("Input.dispatchKeyEvent", {
      type,
      key,
      code: key,
      windowsVirtualKeyCode: code,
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
  card: CardRevision = "historical",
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
  const { first, publication } = await server.host.root(async (ctx) => {
    const history = await ctx.get(CardHistory, { session });
    assert.ok(history.seed);
    return history.seed({ card }, ctx);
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
  await browser.click(showSide);
  const studio =
    '[...document.querySelectorAll("aside h3")].find(h => h.textContent === "Studio")';
  await browser.wait(studio);
  const libraryId = await browser.evaluate<string>(`${studio}.id`);
  return {
    browser,
    first,
    origin,
    pane,
    path,
    publication,
    server,
    restoreTabs: async (
      entries: readonly { piece: readonly string[]; tabs: "one" | "each" }[],
      active: number,
    ) => {
      const part = pane[0];
      const views = Object.fromEntries(
        entries.map(({ piece, tabs }) => [
          `side:${part}${tabs === "each" ? `/${piece.map(encodeURIComponent).join("/")}` : ""}`,
          { kind: "part", part, tabs, piece },
        ]),
      );
      const tabs = Object.keys(views);
      const record = {
        version: 1,
        lastUse: Date.now(),
        value: {
          tree: {
            kind: "split",
            direction: "row",
            sizes: [0.6, 0.4],
            children: [
              {
                kind: "group",
                paneGroup: "g1",
                tabs: ["transcript"],
                active: "transcript",
              },
              { kind: "group", paneGroup: "g2", tabs, active: tabs[active] },
            ],
          },
          views,
          lastThing: "g2",
          unseen: [],
          recent: [tabs[active], "transcript"],
        },
      };
      const key = `pi.page-slot:${as.person}:pi.coding.area:${session}`;
      await browser.evaluate(
        `localStorage.setItem(${JSON.stringify(key)}, ${JSON.stringify(JSON.stringify(record))})`,
      );
      await page.open(path(["~side", part, ...entries[active].piece]));
      await browser.wait(`${element(showSide)} || ${element(hideSide)}`);
      await browser.evaluate(`${element(showSide)}?.click()`);
    },
    derive: () =>
      server.host.root(async (ctx) => {
        const history = await ctx.get(CardHistory, { session });
        assert.ok(history.derive);
        return history.derive(publication, ctx);
      }, context),
    advance: () =>
      server.host.root(async (ctx) => {
        const history = await ctx.get(CardHistory, { session });
        assert.ok(history.advance);
        return history.advance(publication, ctx);
      }, context),
    openPublished: async () => {
      await page.open(path(["~side", ...pane, "revision", publication.task]));
      await browser.wait(
        `location.pathname === ${JSON.stringify(new URL(path(["~side", ...pane]), origin).pathname)}`,
      );
      await browser.wait(`${element(showSide)} || ${element(hideSide)}`);
      await browser.evaluate(`${element(showSide)}?.click()`);
    },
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
  await browser.click(revisionChoice(1));
  await browser.wait(element(version(1)));
  await browser.click(version(1));
  await browser.wait(element(latestChoice));
  const canCompareFirst = await browser.evaluate(`!!${element(compare)}`);
  assert.equal(canCompareFirst, false);
  const browsing = await browser.evaluate("location.pathname");
  assert.equal(browsing, latest);
  await browser.click(latestChoice);
  await browser.wait(element(version(2)));
  await browser.click(editParameters);
  await browser.wait(`${widthInput}?.value === "7"`);

  async function expectPublished(number: number) {
    await browser.wait(element(version(number)));
    await browser.wait(element(viewer));
    const observed = await browser.evaluate("location.pathname");
    const canEdit = await browser.evaluate(`!!${element(editParameters)}`);
    assert.equal(observed, latest);
    assert.equal(canEdit, false);
  }

  await browser.wait(
    `document.querySelector(${JSON.stringify(inlineCard)})?.textContent === "SpacerStudio · 3D design"`,
  );
  const cards = await browser.evaluate(
    `document.querySelectorAll(${JSON.stringify(inlineCard)}).length`,
  );
  assert.equal(cards, 1);
  await browser.click(inlineCard);
  await expectPublished(1);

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
  await expectPublished(1);

  await browser.click(version(1));
  await browser.wait(element(history));
  const activeVersion = await browser.evaluate(
    `${element(`${history} [aria-current="true"]`)}?.getAttribute("aria-label")`,
  );
  assert.equal(activeVersion, "v1");
  await browser.escape();
  await browser.wait(`document.activeElement === ${element(version(1))}`);
  await browser.click(version(1));
  await browser.wait(
    `${element(latestChoice)}?.textContent.includes("4 → 6 mm")`,
  );
  await browser.click(latestChoice);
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

it("reopens editable v2 from its card after selecting v1 in history", {
  skip: BROWSER_SKIP,
}, async (t) => {
  const { browser, origin, pane, path, openLatest } = await openDesignSession(
    t,
    "latest",
  );
  await disableViewerWebgl(browser);
  await openLatest();
  await browser.click(version(2));
  await browser.click(revisionChoice(1));
  await browser.wait(element(version(1)));
  const past = await browser.evaluate("location.pathname");
  assert.equal(past, new URL(path(["~side", ...pane]), origin).pathname);

  await browser.click(inlineCard);

  await browser.wait(element(version(2)));
  const latest = await browser.evaluate("location.pathname");
  assert.equal(latest, new URL(path(["~side", ...pane]), origin).pathname);
  await browser.click(editParameters);
  await browser.wait(`${widthInput}?.value === "6"`);
  await incrementWidth(browser);
  await browser.wait(`${widthInput}?.value === "7"`);
});

for (const layout of ["each", "one"] as const) {
  it(`keeps restored designs on their own tabs when the derived design was in a ${layout === "each" ? "per-design" : "shared"} tab`, {
    skip: BROWSER_SKIP,
  }, async (t) => {
    const { browser, first, derive, restoreTabs, origin, path, pane } =
      await openDesignSession(t);
    const derived = await derive();
    const studioTabs = '[data-ad-tab^="side:ad.studio.pane"]';
    const studioTab = (artifact: string) =>
      `[data-ad-tab="side:ad.studio.pane/${artifact}"]`;
    const selectedTab = `${studioTabs}[aria-selected="true"]`;
    const firstTab = element(studioTab(first.artifact));
    const derivedTab = element(studioTab(derived.artifact));
    const tabCount = `document.querySelectorAll(${JSON.stringify(studioTabs)}).length`;
    const onDesign = (artifact: string) =>
      `location.pathname === ${JSON.stringify(new URL(path(["~side", pane[0], artifact]), origin).pathname)}`;
    const switchTo = async (artifact: string) => {
      const tab = studioTab(artifact);
      await settleSplit(browser, element(tab));
      await browser.click(tab);
      await browser.wait(onDesign(artifact));
    };
    await disableViewerWebgl(browser);
    await restoreTabs(
      [
        { piece: [first.artifact, "revision", first.task], tabs: "each" },
        {
          piece:
            layout === "each"
              ? [derived.artifact]
              : [derived.artifact, "revision", derived.task],
          tabs: layout,
        },
        { piece: [first.artifact], tabs: "each" },
      ],
      layout === "each" ? 2 : 0,
    );
    await browser.wait(
      `${tabCount} === 2 && ${firstTab}?.title === ${JSON.stringify(first.title)} && ${derivedTab}?.title === ${JSON.stringify(derived.title)}`,
    );
    const stayedOnFirst = await browser.evaluate(
      `${element(selectedTab)} === ${firstTab}`,
    );
    assert.equal(stayedOnFirst, true);
    if (layout === "one") {
      await browser.wait(
        `${onDesign(first.artifact)} && ${element(version(1))}?.textContent === "v1"`,
      );
      await settleSplit(browser, element(version(1)));
      await browser.click(version(1));
      await browser.click(latestChoice);
      await browser.wait(element(editParameters));
    }

    await switchTo(derived.artifact);
    await browser.wait(element(version(1)));
    const selectedDerived = await browser.evaluate(
      `${element(selectedTab)} === ${derivedTab}`,
    );
    assert.equal(selectedDerived, true);
    if (layout === "one") {
      await browser.wait(`${element(version(1))}?.textContent === "v1"`);
      await browser.click(version(1));
      await browser.click(latestChoice);
    }
    await browser.click(editParameters);
    await browser.wait(`${widthInput}?.value === "8"`);
    await incrementWidth(browser);
    await browser.wait(`${widthInput}?.value === "9"`);

    await switchTo(first.artifact);
    await browser.wait(element(editParameters));
    await browser.click(version(2));
    await browser.click(revisionChoice(1));
    await browser.wait(`${element(version(1))}?.textContent === "v1"`);
    const tabs = await browser.evaluate(`Array.from(
      document.querySelectorAll(${JSON.stringify(studioTabs)}),
      tab => [tab.title, tab.getAttribute("aria-selected")]
    ).sort()`);
    assert.deepEqual(tabs, [
      [derived.title, "false"],
      [first.title, "true"],
    ]);
    await browser.wait(element(viewer));
    const frames = await browser.evaluate(
      `document.querySelectorAll(${JSON.stringify(`${studioPane} iframe`)}).length`,
    );
    assert.equal(frames, 1);

    await switchTo(derived.artifact);
    await browser.click(editParameters);
    await browser.wait(`${widthInput}?.value === "9"`);
  });
}

it("reopens editable Latest from its card without leaving its comparison route first", {
  skip: BROWSER_SKIP,
}, async (t) => {
  const { browser, openLatest } = await openDesignSession(t, "latest");
  await disableViewerWebgl(browser);
  await openLatest();
  await browser.click(editParameters);
  await browser.wait(`${widthInput}?.value === "6"`);
  await incrementWidth(browser);
  await browser.wait(`${widthInput}?.value === "7"`);
  await browser.click(version(2));
  await browser.click(compare);
  await browser.wait(element(exitComparison));
  const route = await browser.evaluate("location.pathname");

  await browser.click(inlineCard);

  const reopened = await browser.evaluate("location.pathname");
  const comparing = await browser.evaluate(`!!${element(exitComparison)}`);
  assert.equal(reopened, route);
  assert.equal(comparing, false);
  await browser.click(editParameters);
  await browser.wait(`${widthInput}?.value === "7"`);
});

it("keeps focus in the open version history while the design loads", {
  skip: BROWSER_SKIP,
}, async (t) => {
  const { browser, openLatest } = await openDesignSession(t);
  await disableViewerWebgl(browser);
  await holdRequests(browser);
  await openLatest();
  await browser.wait(element(version(2)));
  await browser.evaluate(`${element(version(2))}.focus()`);
  await press(browser, "ArrowDown", 40);
  await browser.wait(`document.activeElement === ${element(latestChoice)}`);
  const ready = await browser.evaluate(`Boolean(${element(editParameters)})`);
  assert.equal(ready, false, "The CAD source is still loading");

  await browser.evaluate("window.releaseRequests()");
  await browser.wait(element(editParameters));

  const focused = await browser.evaluate(
    `document.activeElement === ${element(latestChoice)}`,
  );
  assert.equal(focused, true, "The open menu still owns keyboard focus");
});

it("focuses the destination history trigger when choosing a saved revision by keyboard", {
  skip: BROWSER_SKIP,
}, async (t) => {
  const { browser, openLatest, origin, pane, path } =
    await openDesignSession(t);
  await disableViewerWebgl(browser);
  await openLatest();
  await browser.wait(element(editParameters));
  await browser.evaluate(`${element(version(2))}.focus()`);
  await press(browser, "ArrowDown", 40);
  await browser.wait(`document.activeElement === ${element(latestChoice)}`);
  await press(browser, "ArrowDown", 40);
  await browser.wait(
    `document.activeElement === ${element(revisionChoice(1))}`,
  );
  await browser.enter();
  await browser.wait(`${element(version(1))} && ${element(viewer)}`);
  const route = await browser.evaluate("location.pathname");
  const focused = await browser.evaluate(
    `document.activeElement === ${element(version(1))}`,
  );
  assert.equal(route, new URL(path(["~side", ...pane]), origin).pathname);
  assert.equal(focused, true);
});

it("releases hidden viewers but keeps the active frame through expand and restore", {
  skip: BROWSER_SKIP,
}, async (t) => {
  const { browser, openLatest } = await openDesignSession(t);
  await disableViewerWebgl(browser);
  await openLatest();
  await browser.wait(element(viewer));
  await browser.evaluate(`void (window.studioFrame = ${element(viewer)})`);
  await browser.click('button[aria-label="Expand side view"]');
  await browser.click('button[aria-label="Show chat"]');
  const sameFrame = await browser.evaluate(
    `window.studioFrame === ${element(viewer)}`,
  );
  assert.equal(sameFrame, true);

  await browser.click(version(2));
  await browser.click(revisionChoice(1));
  await browser.wait(`${element(version(1))} && ${element(viewer)}`);
  const frames = `document.querySelectorAll(${JSON.stringify(`${studioPane} iframe`)}).length`;
  const count = await browser.evaluate(frames);
  const retired = await browser.evaluate("!window.studioFrame.isConnected");
  assert.equal(count, 1);
  assert.equal(retired, true);

  await browser.click(hideSide);
  await browser.wait(`${frames} === 0`);
  await browser.click(showSide);
  await browser.wait(`${element(version(1))} && ${element(viewer)}`);
});

it("keeps Latest editable after leaving a pinned current revision and applying", {
  skip: BROWSER_SKIP,
}, async (t) => {
  const { browser, origin, pane, path, openPublished } =
    await openDesignSession(t, "initial");
  await disableViewerWebgl(browser);
  await openPublished();
  await settleSplit(browser, element(version(1)));
  await browser.click(version(1));
  const canEditPinned = await browser.evaluate(`!!${element(editParameters)}`);
  assert.equal(canEditPinned, false);
  await browser.click(latestChoice);
  await browser.click(editParameters);
  await browser.wait(`${widthInput}?.value === "4"`);
  await incrementWidth(browser);
  await browser.wait(`${element(apply)} && !${element(apply)}.disabled`);
  await browser.click(apply);
  await browser.wait(element(version(2)));

  const currentPath = await browser.evaluate("location.pathname");
  assert.equal(currentPath, new URL(path(["~side", ...pane]), origin).pathname);
  await browser.click(editParameters);
  await browser.wait(`${widthInput}?.value === "5"`);
  const canApplyAgain = await browser.evaluate(`!${element(apply)}.disabled`);
  assert.equal(canApplyAgain, false);
});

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
  await browser.wait(element(compare));
  await browser.click(compare);
  await waitForDivider(true);
  const labels = await frame(
    "Array.from(document.querySelectorAll('#cad-wipe span'), label => label.textContent)",
  );
  assert.deepEqual(labels, ["v1", "v2"]);
  await browser.click(exitComparison);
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
  await browser.click(version(2));
  await browser.click(compare);
  await browser.wait("typeof window.releaseCompile === 'function'");
  const pending = await browser.text(shown);
  assert.match(pending, /Preparing comparison/);
  const stale = await frame(visible);
  assert.equal(stale, false);
  await browser.evaluate("window.releaseCompile()");
  await waitForDivider(true);
});

it("exports the saved revision in comparison and restores the unsaved draft on exit", {
  skip: BROWSER_SKIP,
}, async (t) => {
  const { browser, openLatest } = await openDesignSession(t);
  await disableViewerWebgl(browser);
  await openLatest();
  await browser.click(editParameters);
  await browser.wait(`${widthInput}?.value === "6"`);
  await incrementWidth(browser);
  await browser.wait(`${element(apply)} && !${element(apply)}.disabled`);
  await browser.escape();
  await browser.click(version(2));
  await browser.click(compare);

  await browser.evaluate(`(() => {
    const blobs = new Map();
    const create = URL.createObjectURL;
    const click = HTMLAnchorElement.prototype.click;
    URL.createObjectURL = function(blob) {
      const url = create.call(this, blob);
      blobs.set(url, blob);
      return url;
    };
    HTMLAnchorElement.prototype.click = function() {
      const blob = blobs.get(this.href);
      if (!this.download || !blob) return click.call(this);
      window.studioDownload = blob.text().then(source => ({
        filename: this.download,
        source,
      }));
    };
  })()`);
  await browser.click(`${shown} button[aria-label="Export"]`);
  await browser.click(`${exportMenu} [role="menuitem"]:last-of-type`);
  const download = await browser.evaluate<{ filename: string; source: string }>(
    "window.studioDownload",
  );
  assert.equal(download.filename, "Spacer-v2.partdown-project");
  assert.match(download.source, /param width = 6 mm/);
  await browser.escape();
  await browser.click(exitComparison);
  await browser.click(editParameters);
  await browser.wait(`${widthInput}?.value === "7"`);
});

async function holdRequests(browser: OpenedPage["browser"]) {
  await browser.evaluate(`(() => {
    const fetch = window.fetch;
    const send = WebSocket.prototype.send;
    const requests = [];
    window.fetch = function(input, init) {
      if ((init?.method ?? input?.method)?.toUpperCase() !== 'POST') return fetch.call(this, input, init);
      return new Promise(resolve => requests.push(() => resolve(fetch.call(this, input, init))));
    };
    WebSocket.prototype.send = function(data) { requests.push(() => send.call(this, data)); };
    window.releaseRequests = () => {
      window.fetch = fetch;
      WebSocket.prototype.send = send;
      for (const request of requests) request();
    };
  })()`);
}

async function applyDuringComparison({
  browser,
  openLatest,
}: Awaited<ReturnType<typeof openDesignSession>>) {
  await disableViewerWebgl(browser);
  await openLatest();
  await browser.click(version(2));
  await browser.wait(element(compare));
  await browser.escape();
  await browser.click(editParameters);
  await browser.wait(`${widthInput}?.value === "6"`);
  await incrementWidth(browser);
  await browser.wait(`${widthInput}?.value === "7"`);
  await browser.wait(`${element(apply)} && !${element(apply)}.disabled`);

  await holdRequests(browser);
  await browser.click(apply);
  await browser.wait(`${element(shown)}.textContent.includes('Saving')`);
  await browser.click(version(2));
  await browser.click(compare);
  await browser.wait(element(exitComparison));
}

it("shows the saved revision when Apply finishes during a comparison", {
  skip: BROWSER_SKIP,
}, async (t) => {
  const session = await openDesignSession(t);
  const { browser } = session;
  await applyDuringComparison(session);
  await browser.evaluate("window.releaseRequests()");

  await browser.wait(
    `document.activeElement === ${element(version(3))} && ${element(version(3))}`,
  );
  await browser.click(editParameters);
  await browser.wait(`${widthInput}?.value === "7"`);
});

it("shows a refused Apply without leaving the active comparison", {
  skip: BROWSER_SKIP,
}, async (t) => {
  const session = await openDesignSession(t, "latest");
  const { browser } = session;
  await applyDuringComparison(session);
  const saved = await session.advance();
  assert.equal(saved.version, 3);
  await browser.evaluate("window.releaseRequests()");

  await browser.wait(`!${element(shown)}.textContent.includes('Saving')`);
  const status = await browser.text(shown);
  const comparingV2 = await browser.evaluate(
    `Boolean(${element(exitComparison)} && ${element(version(2))})`,
  );
  assert.match(status, /Save failed/);
  assert.equal(comparingV2, true);
  await browser.click(exitComparison);
  await browser.click(editParameters);
  await browser.wait(`${widthInput}?.value === "8"`);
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
  const before = await viewerBounds(browser);

  await browser.click(editParameters);
  await browser.wait(element(parameters));

  const after = await viewerBounds(browser);
  assert.deepEqual(after, before);
});

it("anchors the version menu without resizing or replacing the viewer", {
  skip: BROWSER_SKIP,
}, async (t) => {
  const { browser, openLatest } = await openDesignSession(t);
  await disableViewerWebgl(browser);
  await openLatest();
  const before = await viewerBounds(browser);
  await browser.evaluate(`void (window.studioViewer = ${element(viewer)})`);

  await browser.click(version(2));
  await browser.wait(element(history));

  const after = await viewerBounds(browser);
  const sameViewer = await browser.evaluate(
    `${element(viewer)} === window.studioViewer`,
  );
  const anchored = await browser.evaluate(`(() => {
    const menu = ${element(history)}.getBoundingClientRect();
    const trigger = ${element(version(2))}.getBoundingClientRect();
    return menu.top >= trigger.bottom && Math.abs(menu.right - trigger.right) <= 1;
  })()`);
  assert.deepEqual(after, before);
  assert.equal(sameViewer, true);
  assert.equal(anchored, true);
});
