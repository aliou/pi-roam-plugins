import assert from "node:assert/strict";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { it } from "node:test";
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
const change = `${shown} button[aria-haspopup="dialog"]:not([aria-label])`;
const parameters = `${shown} [role="dialog"][aria-label="Parameters"]`;
const width = `${parameters} input[type="number"]`;
const history = `${shown} [role="dialog"][aria-label="Version history"]`;
const back = `${shown} section > div > span + button:not([aria-haspopup])`;
const version = (number: number) =>
  `${shown} button[aria-label="Version history · v${number}"]`;
const element = (selector: string) =>
  `document.querySelector(${JSON.stringify(selector)})`;
const widthInput = element(width);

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

it("opens a stored call's published version from Transcript and Steps without losing the latest draft", {
  skip: BROWSER_SKIP,
}, async (t) => {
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
    return history.seed({}, ctx);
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
  await browser.click(
    `section[aria-labelledby=${JSON.stringify(libraryId)}] button`,
  );
  await browser.click(change);
  await browser.wait(`${widthInput}?.value === "6"`);
  const latest = await browser.evaluate("location.pathname");
  assert.equal(latest, new URL(path(["~side", ...pane]), origin).pathname);
  await browser.click(width);
  for (const type of ["keyDown", "keyUp"]) {
    await browser.call("Input.dispatchKeyEvent", {
      type,
      key: "ArrowUp",
      code: "ArrowUp",
      windowsVirtualKeyCode: 38,
    });
  }
  await browser.wait(`${widthInput}?.value === "7"`);

  await browser.escape();
  await browser.wait(`document.activeElement === ${element(change)}`);
  await browser.click(version(2));
  await browser.click(`${history} li:last-child button`);
  await browser.wait(element(version(1)));
  const browsing = await browser.evaluate("location.pathname");
  assert.equal(browsing, latest);
  await browser.click(back);
  await browser.wait(`document.activeElement === ${element(version(2))}`);
  await browser.click(change);
  await browser.wait(`${widthInput}?.value === "7"`);

  async function expectPublished(task: string, number: number) {
    await browser.wait(element(version(number)));
    const pinnedPath = path(["~side", ...pane, "revision", task]);
    const observed = await browser.evaluate("location.pathname");
    const canChange = await browser.evaluate(`!!${element(change)}`);
    const backLabel = await browser.text(back);
    assert.equal(observed, new URL(pinnedPath, origin).pathname);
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
  await browser.wait(`${widthInput}?.value === "7"`);
  const returned = await browser.evaluate("location.pathname");
  assert.equal(returned, latest);
  assert.deepEqual(server.errors, []);
  assert.deepEqual(browser.errors, []);
});
