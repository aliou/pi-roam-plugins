import assert from "node:assert/strict";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:http";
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
  Browser,
  DESKTOP,
  type OpenedPage,
  openPage,
  owner,
  targetPath,
  thingsStore,
} from "@earendil-works/pi-roam/v1/testing";
import { CardHistory } from "../../../../test/fixtures/studio-card-history/contract.ts";
import { plateSource, readPlate } from "../../src/plate.ts";
import { frameDocument } from "../../src/web/viewer/frame-document.ts";

const webglSkip =
  BROWSER_SKIP ||
  (!process.env.STUDIO_CHROMIUM_BIN &&
    "Set CHROMIUM_BIN to run WebGL browser tests");
const transcript = "[data-transcript-scroller]";
const steps = "[data-transcript-steps] [data-step=design]";
const card = "button:has(> span > bdi)";
const sandboxedFrame = 'iframe[sandbox="allow-scripts"]';
const element = (selector: string) =>
  `document.querySelector(${JSON.stringify(selector)})`;

async function openSavedCad(
  t: TestContext,
  colorScheme: "light" | "dark",
  withRevision: boolean,
) {
  const staged = await mkdtemp(join(tmpdir(), "studio-thumbnail-"));
  let page: OpenedPage | undefined;
  t.after(async () => {
    try {
      await page?.close(context);
    } finally {
      await rm(staged, { recursive: true, force: true });
    }
  });
  const fixture = "test/fixtures/studio-card-history";
  const three = dirname(fileURLToPath(import.meta.resolve("three")));
  await Promise.all([
    ...["package.json", "plugins/studio", "plugins/ui", fixture].map((path) =>
      cp(
        resolve(import.meta.dirname, "../../../..", path),
        join(staged, path),
        {
          recursive: true,
          filter: (entry) => basename(entry) !== "node_modules",
        },
      ),
    ),
    cp(resolve(three, ".."), join(staged, "node_modules/three"), {
      recursive: true,
    }),
  ]);
  page = await openPage(
    {
      plugins: [staged, join(staged, fixture)],
      as: owner,
      viewport: DESKTOP,
      colorScheme,
    },
    context,
  );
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
  const session = sessionOf(workspace);
  const { publication } = await page.server.host.root(async (ctx) => {
    const history = await ctx.get(CardHistory, { session });
    assert.ok(history.seed);
    return history.seed({ card: withRevision ? "historical" : "initial" }, ctx);
  }, context);
  const path = (piece: string[]) =>
    targetPath(
      [things.pi, workspace],
      { kind: "workspace", workspace },
      { kind: "app", app: CodingApp },
      piece,
    );
  await page.open(path([]));
  const pane = ["~side", "ad.studio.pane", publication.artifact];
  return { ...page, designPath: new URL(path(pane), page.origin).pathname };
}

for (const [scheme, surface, historical] of [
  ["light", transcript, false],
  ["dark", steps, true],
] as const) {
  it(`previews and opens ${historical ? "the past revision from dark Steps" : "Latest from the light transcript"}`, {
    skip: webglSkip,
  }, async (t) => {
    const { browser, server, designPath } = await openSavedCad(
      t,
      scheme,
      historical,
    );
    if (surface === steps) {
      await browser.click("button[data-transcript-activity]");
      const step = `${steps} button[aria-expanded]`;
      await browser.wait(element(step));
      if (
        await browser.evaluate(
          `${element(step)}.getAttribute("aria-expanded") === "false"`,
        )
      )
        await browser.click(step);
    }
    const button = `${surface} ${card}`;
    const canvas = `${button} canvas`;
    await browser.wait(element(canvas));

    const title = await browser.text(button);
    assert.equal(title, "SpacerStudio · 3D design");
    const pixels = await browser.evaluate(`(() => {
      const canvas = ${element(canvas)};
      const context = canvas.getContext("2d");
      return [...[0, canvas.width / 2].map(x => context.getImageData(x, canvas.height / 2, 1, 1).data[3]),
        document.querySelectorAll(${JSON.stringify(sandboxedFrame)}).length];
    })()`);
    assert.deepEqual(pixels, [0, 255, 0]);
    assert.deepEqual(browser.errors, []);
    assert.deepEqual(server.errors, []);

    await browser.click(button);
    await browser.wait(`location.pathname === ${JSON.stringify(designPath)}`);
    const pane = '[data-pane-body^="side:ad.studio.pane/"]:not([hidden])';
    const history = `${pane} button[aria-label="Version history · v1"]`;
    await browser.wait(
      `${element(history)}?.textContent === ${JSON.stringify(historical ? "v1" : "Latest · v1")}`,
    );
  });
}

async function openSnapshotFrame(t: TestContext) {
  const server = createServer((request, response) => {
    response.setHeader("content-type", "text/html; charset=utf-8");
    if (request.url === "/frame") return response.end(frameDocument());
    response.end(`<iframe src="/frame" sandbox="allow-scripts" hidden></iframe>
      <script>
        window.addEventListener("message", (event) => {
          if (event.source !== document.querySelector('iframe').contentWindow) return;
          if (event.data === 'ad.studio.ready') window.frameReady = true;
          if (event.data && Object.hasOwn(event.data, 'thumbnail')) window.preview = event.data.thumbnail;
        });
      </script>`);
  });
  await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready));
  t.after(() => server.close());
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const browser = await Browser.start();
  t.after(() => browser.close());
  await browser.open(`http://127.0.0.1:${address.port}`);
  await browser.wait("window.frameReady");
  return browser;
}

const scene = `api.part("block", "Block", new THREE.Mesh(
  new THREE.BoxGeometry(3, 2, 1), api.material(0x447744)
));`;
const plate = readPlate(
  plateSource({ width: 10, depth: 5, thickness: 2, radius: 1, holes: [] }),
);

for (const [name, source] of [
  ["scene", scene],
  ["plate", plate?.source],
] as const) {
  it(`renders a saved ${name} without mounting an interactive viewer`, {
    skip: webglSkip,
  }, async (t) => {
    assert.ok(source);
    const browser = await openSnapshotFrame(t);
    await browser.evaluate(
      `${element("iframe")}.contentWindow.postMessage({ scene: ${JSON.stringify(source)}, thumbnail: true }, "*")`,
    );
    await browser.wait("window.preview instanceof ImageData");

    const pixels = await browser.evaluate(`(() => {
      const {width, height, data} = window.preview;
      return [width, height, data[3], data[((height / 2 * width) + width / 2) * 4 + 3]];
    })()`);
    assert.deepEqual(pixels, [144, 104, 0, 255]);
    assert.deepEqual(browser.errors, []);
  });
}

for (const [name, guide] of [
  [
    "a hidden subtree",
    `const hidden = new THREE.Group();
hidden.visible = false;
hidden.add(guide);
api.part("guide", "Guide", hidden);`,
  ],
  [
    "an invisible material",
    `guide.material.visible = false;
api.part("guide", "Guide", guide);`,
  ],
] as const) {
  it(`fits a visible scene without framing ${name}`, {
    skip: webglSkip,
  }, async (t) => {
    const browser = await openSnapshotFrame(t);
    const source = `${scene}
const guide = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), api.material(0x444477));
guide.position.set(10000, 10000, 10000);
${guide}`;

    const paintedPixels = async (value: string) => {
      await browser.evaluate(
        `${element("iframe")}.contentWindow.postMessage({ scene: ${JSON.stringify(value)}, thumbnail: true }, "*")`,
      );
      await browser.wait("window.preview !== undefined");
      return browser.evaluate<number>(`window.preview ? window.preview.data.reduce(
        (pixels, value, index) => pixels + Number(index % 4 === 3 && value > 0), 0
      ) : 0`);
    };
    const baseline = await paintedPixels(scene);
    assert.ok(baseline > 2000, "the visible block fills the thumbnail");
    await browser.reload();
    await browser.wait("window.frameReady");
    const withGuide = await paintedPixels(source);

    assert.equal(withGuide, baseline);
  });
}

it("declines a broken scene without breaking the parent page", {
  skip: webglSkip,
}, async (t) => {
  const browser = await openSnapshotFrame(t);
  await browser.evaluate(
    `${element("iframe")}.contentWindow.postMessage({ scene: "throw new Error('unavailable');", thumbnail: true }, "*")`,
  );
  await browser.wait("window.preview === null");

  assert.deepEqual(browser.errors, []);
});
