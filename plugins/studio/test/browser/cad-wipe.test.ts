import assert from "node:assert/strict";
import { createServer } from "node:http";
import { it, type TestContext } from "node:test";
import { BROWSER_SKIP, Browser } from "@earendil-works/pi-roam/v1/testing";
import { BoxGeometry } from "three";
import { frameDocument } from "../../src/web/viewer/frame-document.ts";
import type { ViewerTheme } from "../../src/web/viewer/viewer-theme.ts";

const webglSkip =
  BROWSER_SKIP ||
  (!process.env.STUDIO_CHROMIUM_BIN &&
    "Set CHROMIUM_BIN to run WebGL browser tests");

function theme(scheme: ViewerTheme["scheme"]): ViewerTheme {
  const dark = scheme === "dark";
  const canvas = dark ? "#161616" : "#f6f6f6";
  const surface = dark ? "#303030" : "#ffffff";
  const text = dark ? "#ffffff" : "#181818";
  const accent = "#376cec";
  return {
    scheme,
    css: {
      canvas,
      surface,
      text,
      accent,
      control: surface,
      hover: surface,
      muted: text,
      positive: "#267246",
      negative: "#b44b40",
      border: "#808080",
      grid: "#808080",
      axis: "#c08040",
    },
    graphics: {
      canvas: Number.parseInt(canvas.slice(1), 16),
      grid: 0x808080,
      axis: 0xc08040,
      accent: 0x376cec,
    },
  };
}

function box(id: string, width: number, x: number) {
  const geometry = new BoxGeometry(width, 10, 4)
    .translate(x, 0, 2)
    .toNonIndexed();
  return {
    id,
    name: id,
    color: "#ae7840",
    positions: Array.from(geometry.getAttribute("position").array),
  };
}

async function openFrame(t: TestContext) {
  const server = createServer((request, response) => {
    response.setHeader("content-type", "text/html; charset=utf-8");
    if (request.url === "/frame") return response.end(frameDocument());
    response.end(`<!doctype html><body style="margin:0">
      <iframe style="display:block;border:0;width:511px;height:451px"></iframe>
      <script>
        const frame = document.querySelector('iframe');
        window.addEventListener('message', ({ source, data }) => {
          if (source !== frame.contentWindow) return;
          if (data === 'ad.studio.ready') window.frameReady = true;
          if (data?.selectedPart !== undefined) window.picked = data.selectedPart;
        });
        frame.src = '/frame';
      </script>`);
  });
  await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready));
  t.after(() => server.close());
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const browser = await Browser.start();
  t.after(() => browser.close());
  await browser.call("Emulation.setDeviceMetricsOverride", {
    width: 650,
    height: 550,
    deviceScaleFactor: 1.5,
    mobile: false,
  });
  await browser.call("Page.addScriptToEvaluateOnNewDocument", {
    source: `if (window !== parent) {
      const getContext = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function(type, options) {
        return getContext.call(this, type, type === 'webgl2' ? { ...options, preserveDrawingBuffer: true } : options);
      };
    }`,
  });
  await browser.open(`http://127.0.0.1:${address.port}`);
  await browser.wait("window.frameReady");
  const tree = await browser.call("Page.getFrameTree");
  const { frameTree } = tree as {
    frameTree: { childFrames: { frame: { id: string } }[] };
  };
  const world = await browser.call("Page.createIsolatedWorld", {
    frameId: frameTree.childFrames[0]?.frame.id,
    worldName: "studio-test",
  });
  const { executionContextId } = world as { executionContextId: number };

  async function frame<T>(expression: string) {
    const result = await browser.call("Runtime.evaluate", {
      expression,
      contextId: executionContextId,
      returnByValue: true,
      awaitPromise: true,
    });
    const response = result as {
      result: { value: T };
      exceptionDetails?: object;
    };
    assert.equal(response.exceptionDetails, undefined, expression);
    return response.result.value;
  }

  function send(message: object) {
    return browser.evaluate(`document.querySelector('iframe').contentWindow.postMessage(
      JSON.parse(${JSON.stringify(JSON.stringify(message))}, (key, value) =>
        key === 'positions' ? new Float32Array(value) : value), '*')`);
  }

  function waitFor(condition: string) {
    return frame(`new Promise(resolve => {
      function check() {
        if (${condition}) resolve();
        else requestAnimationFrame(check);
      }
      check();
    })`);
  }

  return { browser, frame, send, waitFor };
}

type Fixture = Awaited<ReturnType<typeof openFrame>>;

async function drag(
  { browser }: Fixture,
  x: number,
  y: number,
  dx: number,
  dy: number,
) {
  await browser.call("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
  await browser.call("Input.dispatchMouseEvent", {
    type: "mousePressed",
    x,
    y,
    button: "left",
    buttons: 1,
    clickCount: 1,
  });
  await browser.call("Input.dispatchMouseEvent", {
    type: "mouseMoved",
    x: x + dx,
    y: y + dy,
    button: "left",
    buttons: 1,
  });
  await browser.call("Input.dispatchMouseEvent", {
    type: "mouseReleased",
    x: x + dx,
    y: y + dy,
    button: "left",
    buttons: 0,
    clickCount: 1,
  });
}

const wipe = "document.getElementById('cad-wipe')";
const slider = "document.getElementById('wipe-divider')";

async function key({ frame }: Fixture, key: string) {
  await frame(
    `${slider}.dispatchEvent(new KeyboardEvent('keydown', { key: ${JSON.stringify(key)}, bubbles:true }))`,
  );
}

async function pixelsMatch(fixture: Fixture, split: number) {
  const { frame } = fixture;
  await frame(`window.snapshots = []; window.capture = () => {
    const gl = document.querySelector('canvas').getContext('webgl2');
    if (!gl.getContextAttributes().preserveDrawingBuffer) throw new Error('Expected to read the rendered drawing buffer');
    const { drawingBufferWidth: width, drawingBufferHeight: height } = gl;
    const pixels = new Uint8Array(width * height * 4);
    gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    snapshots.push(pixels);
  }; capture()`);
  await key(fixture, "End");
  await frame("capture()");
  await key(fixture, "Home");
  await frame("capture()");
  const results = await frame<{
    wrong: number;
    different: number;
  }>(`(() => {
    const width = document.querySelector('canvas').width;
    const [actual, left, right] = snapshots;
    let wrong = 0;
    let different = 0;
    for (let i = 0; i < actual.length; i += 4) {
      const x = (i / 4) % width;
      const expected = x < ${split} ? left : right;
      if (actual[i] !== expected[i] || actual[i+1] !== expected[i+1] || actual[i+2] !== expected[i+2]) wrong++;
      if (left[i] !== right[i] || left[i+1] !== right[i+1] || left[i+2] !== right[i+2]) different++;
    }
    return { wrong, different };
  })()`);
  assert.equal(
    results.wrong,
    0,
    "comparison must reproduce each side at the same camera pose without a seam",
  );
  assert.ok(
    results.different > 500,
    "fixture revisions must render visibly different geometry",
  );
}

it("keeps the WebGL wipe aligned through drag, orbit, resizing and a live theme change", {
  skip: webglSkip,
}, async (t) => {
  const fixture = await openFrame(t);
  const { frame, send, waitFor, browser } = fixture;
  const parts = [box("block", 14, 0), box("tab", 5, 9.5)];
  const comparison = {
    left: { task: "first", version: 1, parts: [box("block", 14, 0)] },
    right: { task: "second", version: 2, parts },
  };
  await send({ scene: "", parts, comparison, theme: theme("light") });
  await waitFor(
    `!${wipe}.hidden || document.getElementById('status').textContent !== 'Preparing scene…'`,
  );
  const hidden = await frame(`${wipe}.hidden`);
  const status = await frame<string>(
    "document.getElementById('status').textContent",
  );
  const versions = await frame(
    `Array.from(${wipe}.querySelectorAll('span'), element => element.textContent)`,
  );
  const light = await frame(`getComputedStyle(${slider}).backgroundColor`);
  assert.equal(hidden, false, status);
  assert.deepEqual(versions, ["v1", "v2"]);
  assert.equal(light, "rgb(255, 255, 255)");
  await drag(fixture, 255, 225, 0, 0);
  const comparisonPick = await browser.evaluate("window.picked");
  assert.equal(comparisonPick, null);
  await frame("window.canvas = document.querySelector('canvas')");
  const { x, y } = await frame<{ x: number; y: number }>(
    `(() => { const r = ${slider}.getBoundingClientRect(); return { x: (r.left+r.right)/2, y: (r.top+r.bottom)/2 }; })()`,
  );
  const hit = await frame(
    `document.elementFromPoint(${x}, ${y}).closest('#wipe-divider') === ${slider}`,
  );
  assert.equal(hit, true);
  await drag(fixture, x, y, 64, 0);
  const moved = await frame(`${slider}.getAttribute('aria-valuenow')`);
  assert.equal(moved, "63");
  await pixelsMatch(
    fixture,
    Math.round(Math.floor(511 * 1.5) * (0.5 + 64 / 511)),
  );

  await drag(fixture, 120, 230, 40, 22);
  await browser.evaluate(
    "document.querySelector('iframe').style.width = '487px'",
  );
  await waitFor("canvas.width === 730");
  await send({ theme: theme("dark") });
  await waitFor("document.documentElement.style.colorScheme === 'dark'");
  const dark = await frame(`getComputedStyle(${slider}).backgroundColor`);
  assert.equal(dark, "rgb(48, 48, 48)");
  for (let i = 0; i < 10; i++) await key(fixture, "ArrowRight");
  const centered = await frame(`${slider}.getAttribute('aria-valuenow')`);
  assert.equal(centered, "50");
  await pixelsMatch(fixture, 365);

  await send({ comparison: null });
  await waitFor(
    `${wipe}.hidden && !document.getElementById('viewer-controls').hidden`,
  );
  const sameCanvas = await frame(
    "document.querySelector('canvas') === canvas && document.querySelectorAll('canvas').length === 1",
  );
  assert.equal(sameCanvas, true);
  await drag(fixture, 243, 224, 0, 0);
  await browser.wait("window.picked === 'block' || window.picked === 'tab'");
});

it("keeps the selected CAD interactive when the earlier mesh is invalid", {
  skip: webglSkip,
}, async (t) => {
  const fixture = await openFrame(t);
  const { frame, send, waitFor, browser } = fixture;
  const parts = [box("block", 14, 0)];
  await send({
    scene: "",
    parts,
    comparison: {
      left: { task: "first", version: 1, parts: [] },
      right: { task: "second", version: 2, parts },
    },
    theme: theme("light"),
  });
  await waitFor(
    "document.getElementById('status').textContent !== 'Preparing scene…'",
  );
  const status = await frame("document.getElementById('status').textContent");
  const wipeHidden = await frame(`${wipe}.hidden`);
  assert.equal(status, "Could not compare these versions.");
  assert.equal(wipeHidden, true);
  await drag(fixture, 255, 225, 0, 0);
  await browser.wait("window.picked === 'block'");
});

it("keeps authored scenes interactive when a comparison payload is present", {
  skip: webglSkip,
}, async (t) => {
  const fixture = await openFrame(t);
  const { frame, send, waitFor, browser } = fixture;
  await send({
    scene: `api.part('authored', 'Authored block', new THREE.Mesh(new THREE.BoxGeometry(8, 8, 8), api.material(0x4477aa)));`,
    comparison: { left: { parts: [] }, right: { parts: [] } },
    theme: theme("light"),
  });
  await waitFor(
    "!document.getElementById('viewer-controls').hidden || document.getElementById('status').textContent !== 'Preparing scene…'",
  );
  const controlsHidden = await frame(
    "document.getElementById('viewer-controls').hidden",
  );
  const status = await frame<string>(
    "document.getElementById('status').textContent",
  );
  const wipeHidden = await frame(`${wipe}.hidden`);
  assert.equal(controlsHidden, false, status);
  assert.equal(wipeHidden, true);
  await drag(fixture, 255, 225, 0, 0);
  await browser.wait("window.picked === 'authored'");
});
