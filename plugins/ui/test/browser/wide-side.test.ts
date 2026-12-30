import assert from "node:assert/strict";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { after, before, it, type TestContext } from "node:test";
import {
  BACKGROUND_CONTEXT as context,
  sessionOf,
} from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
  BROWSER_SKIP,
  type Browser,
  DESKTOP,
  openPage,
  owner,
  targetPath,
  thingsStore,
} from "@earendil-works/pi-roam/v1/testing";
import { CardHistory } from "../../../../test/fixtures/studio-card-history/contract.ts";

const root = "[data-ad-ui]";
const studio = '[data-pane-body^="side:ad.studio.pane/"]:not([hidden])';
const card = "[data-transcript-scroller] button:has(> span > bdi)";
const activity = "button[data-transcript-activity]";
const step = "[data-transcript-steps] [data-step=design]";
const stepCard = `${step} button:has(> span > bdi)`;
const aside = `${root} > aside`;
const divider = `${aside} [role=separator]`;
const toggle = "[data-ad-toggle-side]";
const chat = "[data-transcript-scroller]";
const element = (selector: string) =>
  `document.querySelector(${JSON.stringify(selector)})`;
const split = `${element(root)}.getBoundingClientRect()`;
const side = `${element(aside)}.getBoundingClientRect()`;
const width = `(100 * ${side}.width / ${split}.width)`;
const visible = `(100 * Math.max(0, ${split}.right - ${side}.left) / ${split}.width)`;
const animations = `[...${element(root)}.getAnimations(), ...${element(aside)}.getAnimations()]`;
const requested = `${element(divider)}.ariaValueNow`;
const fixture = "test/fixtures/studio-card-history";
let staged: string | undefined;

before(async () => {
  if (BROWSER_SKIP) return;
  const checkout = resolve(import.meta.dirname, "../../../..");
  const workspace = await mkdtemp(join(tmpdir(), "ui-browser-"));
  staged = workspace;
  const three = createRequire(join(checkout, "plugins/studio/package.json"));
  await Promise.all([
    ...["package.json", "plugins/ui", "plugins/studio", fixture].map((path) =>
      cp(join(checkout, path), join(workspace, path), {
        recursive: true,
        filter: (entry) => basename(entry) !== "node_modules",
      }),
    ),
    cp(
      resolve(dirname(three.resolve("three")), ".."),
      join(workspace, "node_modules/three"),
      { recursive: true },
    ),
  ]);
});

after(async () => {
  if (staged !== undefined) await rm(staged, { recursive: true, force: true });
});

async function openSession(t: TestContext, motion = "no-preference") {
  assert.ok(staged);
  const page = await openPage(
    { plugins: [staged, join(staged, fixture)], as: owner, viewport: DESKTOP },
    context,
  );
  t.after(() => page.close(context));
  await page.browser.call("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-reduced-motion", value: motion }],
  });
  await page.browser.call("Animation.enable");
  await page.browser.call("Animation.setPlaybackRate", { playbackRate: 0.25 });
  const things = await thingsStore(page.server.host, context);
  const workspace = await things.makeWorkspace(
    {
      kind: SessionWorkspace.name,
      name: "Designs",
      workspace: things.pi,
      input: {},
      by: { kind: "person", person: page.as.person },
    },
    context,
  );
  await page.server.host.root(async (ctx) => {
    const history = await ctx.get(CardHistory, {
      session: sessionOf(workspace),
    });
    assert.ok(history.seed);
    await history.seed(
      { withRevision: false, duplicateTitle: false, repeatedParts: false },
      ctx,
    );
  }, context);
  await page.open(
    targetPath(
      [things.pi, workspace],
      { kind: "workspace", workspace },
      { kind: "app", app: CodingApp },
      [],
    ),
  );
  await page.browser.wait(
    `${element(card)}?.textContent === "SpacerStudio · 3D design"`,
  );
  return page.browser;
}

async function showSteps(browser: Browser) {
  await browser.click(activity);
  await browser.wait(element(step));
  await browser.wait(`Math.abs(${visible} - 42) < 0.01`);
}

async function freezeOpening(browser: Browser) {
  await browser.call("Animation.setPlaybackRate", { playbackRate: 0 });
  await browser.click(card);
  await browser.wait(`${element(studio)} && ${requested} === "72"`);
  const share = await browser.evaluate<number>(`(() => {
    for (const animation of ${animations}) animation.currentTime = 40;
    return ${visible};
  })()`);
  assert.ok(share > 20 && share < 65, `Opening is in progress: ${share}%`);
  return share;
}

async function narrowWithKey(browser: Browser) {
  for (const type of ["keyDown", "keyUp"]) {
    await browser.call("Input.dispatchKeyEvent", {
      type,
      key: "ArrowRight",
      code: "ArrowRight",
      windowsVirtualKeyCode: 39,
    });
  }
}

async function touchPreview(browser: Browser, share: number) {
  const box = await browser.box(root);
  const handle = await browser.box(divider);
  const y = handle.y + handle.height / 2;
  await browser.call("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x: handle.x + handle.width / 2, y }],
  });
  await browser.call("Input.dispatchTouchEvent", {
    type: "touchMove",
    touchPoints: [{ x: box.x + box.width * (1 - share / 100), y }],
  });
  await browser.wait(`Math.abs(${visible} - ${share}) < 0.01`);
}

async function sampleWidths(
  browser: Browser,
  measure: string,
  action: () => Promise<void>,
) {
  await browser.evaluate(`(() => {
    const widths = [];
    let frame;
    function sample() {
      widths.push(${measure});
      frame = requestAnimationFrame(sample);
    }
    window.stopSamplingWidths = () => {
      cancelAnimationFrame(frame);
      return [...widths, ${measure}];
    };
    sample();
  })()`);
  await action();
  return browser.evaluate<number[]>("window.stopSamplingWidths()");
}

async function moveSide(
  browser: Browser,
  selector: string,
  from: number,
  to: number,
  measure = visible,
) {
  const widths = await sampleWidths(browser, measure, async () => {
    await browser.click(selector);
    await browser.wait(`Math.abs(${measure} - ${to}) < 0.01`);
  });
  const trace = widths.map((share) => share.toFixed(1)).join(", ");
  const progress = widths.map((share) => (share - from) / (to - from));
  assert.ok(Math.abs(widths[0] - from) < 0.01, `Starts at ${from}%: ${trace}`);
  assert.ok(
    new Set(progress.filter((point) => point > 0.15 && point < 0.85)).size >= 2,
    `Passes through the middle of the split change: ${trace}`,
  );
  for (let i = 1; i < progress.length; i++) {
    const change = progress[i] - progress[i - 1];
    assert.ok(
      change >= -0.01 && change < 0.85,
      `Moves without a jump or reversal: ${trace}`,
    );
  }
  return trace;
}

it("animates the sidebar from Steps to the wide Transcript card view", {
  skip: BROWSER_SKIP,
}, async (t) => {
  const browser = await openSession(t);
  await showSteps(browser);

  const opened = await moveSide(browser, card, 42, 72, width);
  await browser.wait(element(studio));
  const returned = await moveSide(browser, activity, 72, 42, width);
  await browser.wait(element(step));
  t.diagnostic(`Sidebar width (% of split): ${opened} / ${returned}`);
});

it("slides a closed sidebar to the wide card view and back without replacing either pane", {
  skip: BROWSER_SKIP,
}, async (t) => {
  const browser = await openSession(t);
  await browser.evaluate(`void (window.openChat = ${element(chat)})`);

  const opened = await moveSide(browser, card, 0, 72);
  await browser.wait(element(studio));
  await browser.evaluate(`void (window.openStudio = ${element(studio)})`);
  const closed = await moveSide(browser, toggle, 72, 0);
  await moveSide(browser, card, 0, 72);

  const kept = await browser.evaluate(
    `[window.openChat === ${element(chat)}, window.openStudio === ${element(studio)}]`,
  );
  assert.deepEqual(kept, [true, true]);
  t.diagnostic(`Visible sidebar (% of split): ${opened} / ${closed}`);
});

it("keeps manual Steps card sizing and divider focus until switching views", {
  skip: BROWSER_SKIP,
}, async (t) => {
  const browser = await openSession(t);
  await showSteps(browser);
  const trigger = `${step} button[aria-expanded]`;
  const expanded = await browser.evaluate(`${element(trigger)}.ariaExpanded`);
  if (expanded !== "true") await browser.click(trigger);
  await moveSide(browser, stepCard, 42, 72, width);
  await browser.wait(element(studio));

  const box = await browser.box(root);
  await browser.drag(
    divider,
    box.x + box.width * 0.4,
    box.y + box.height * 0.5,
    async () => {
      const share = await browser.evaluate<number>(width);
      assert.ok(
        Math.abs(share - 60) < 0.01,
        `Divider follows the drag: ${share}`,
      );
    },
  );
  await narrowWithKey(browser);
  const resized = await browser.evaluate(requested);
  const focused = await browser.evaluate(
    `document.activeElement === ${element(divider)}`,
  );
  assert.equal(resized, "58");
  assert.equal(focused, true);

  await browser.click(card);
  const share = await browser.evaluate<number>(width);
  assert.ok(
    Math.abs(share - 58) < 0.01,
    `Opening the same card keeps the manual width: ${share}`,
  );
  await moveSide(browser, activity, 58, 42, width);
  await moveSide(browser, card, 42, 72, width);
});

it("keeps the divider under the pointer when grabbed during opening", {
  skip: BROWSER_SKIP,
}, async (t) => {
  const browser = await openSession(t);
  await freezeOpening(browser);
  const box = await browser.box(root);

  await browser.drag(
    divider,
    box.x + box.width * 0.4,
    box.y + box.height * 0.5,
    async () => {
      const share = await browser.evaluate<number>(visible);
      assert.ok(Math.abs(share - 60) < 0.01, `Visible width: ${share}%`);
    },
  );
});

it("narrows from the rendered split when using the keyboard during opening", {
  skip: BROWSER_SKIP,
}, async (t) => {
  const browser = await openSession(t);
  const before = await freezeOpening(browser);
  await browser.evaluate(`${element(divider)}.focus({ preventScroll: true })`);

  await narrowWithKey(browser);

  const after = await browser.evaluate<number>(visible);
  const expected = Math.round(before - 2);
  assert.ok(Math.abs(after - expected) < 0.01, `${before}% → ${after}%`);
});

for (const committed of [false, true]) {
  it(`restores ${committed ? "the committed width" : "automatic sizing"} on drag cancel`, {
    skip: BROWSER_SKIP,
  }, async (t) => {
    const browser = await openSession(t);
    await browser.click(card);
    await browser.wait(`Math.abs(${visible} - 72) < 0.01`);
    if (committed) {
      await browser.evaluate(
        `${element(divider)}.focus({ preventScroll: true })`,
      );
      await narrowWithKey(browser);
      await browser.wait(`Math.abs(${visible} - 70) < 0.01`);
    }
    await browser.call("Animation.setPlaybackRate", { playbackRate: 0 });
    await touchPreview(browser, 60);

    await browser.call("Input.dispatchTouchEvent", {
      type: "touchCancel",
      touchPoints: [],
    });

    const target = committed ? 70 : 72;
    const restored = await browser.evaluate(requested);
    const shown = await browser.evaluate<number>(visible);
    assert.equal(restored, String(target));
    assert.equal(Math.round(shown), committed ? target : 60);
    await browser.call("Animation.setPlaybackRate", { playbackRate: 1 });
    await browser.wait(`Math.abs(${visible} - ${target}) < 0.01`);
  });
}

it("finishes an opening slide when reduced motion is enabled mid-slide", {
  skip: BROWSER_SKIP,
}, async (t) => {
  const browser = await openSession(t);
  await freezeOpening(browser);

  await browser.call("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-reduced-motion", value: "reduce" }],
  });

  const share = await browser.evaluate<number>(visible);
  const running = await browser.evaluate<number>(`${animations}.length`);
  assert.equal(Math.round(share), 72);
  assert.equal(running, 0);
});

it("changes directly to the wide view with reduced motion", {
  skip: BROWSER_SKIP,
}, async (t) => {
  const browser = await openSession(t, "reduce");
  await showSteps(browser);

  const widths = await sampleWidths(browser, width, async () => {
    await browser.click(card);
    await browser.wait(`Math.abs(${width} - 72) < 0.01`);
  });

  assert.deepEqual([...new Set(widths.map(Math.round))], [42, 72]);
});
