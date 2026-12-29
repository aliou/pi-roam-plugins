import { authorBundle, frameBundle } from "./scene-runtime.generated.ts";

export function frameDocument() {
  const nonce = Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
  const args = JSON.stringify(authorBundle);
  const script = JSON.stringify(
    `${frameBundle}\n;window.addEventListener("message", function accept(event) {
      if(event.source!==parent || typeof event.data?.scene!=="string") return;
      window.removeEventListener("message",accept);
      parent.postMessage("ad.studio.accepted","*");
      SceneFrame.mount(${args},event.data.scene,event.data.parts,event.data.theme);
    });
    parent.postMessage("ad.studio.ready","*");`,
  ).replaceAll("<", "\\u003c");

  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; connect-src 'none'; script-src 'nonce-${nonce}'; worker-src blob:; style-src 'nonce-${nonce}'; base-uri 'none'; form-action 'none'">
<meta name="viewport" content="width=device-width, initial-scale=1">
<style nonce="${nonce}">
:root { color-scheme: light dark; font: 13px/1.4 system-ui, sans-serif; color: var(--text, CanvasText); background: var(--canvas, Canvas); }
* { box-sizing: border-box; }
body { margin: 0; height: 100dvh; display: grid; grid-template-rows: auto minmax(0, 1fr) auto; }
.bar { display: flex; flex-wrap: wrap; align-items: center; gap: .45rem; padding: .5rem .65rem; background: var(--surface, Canvas); min-width: 0; }
button, select { font: inherit; color: inherit; min-width: 0; padding: .35rem .55rem; border: 1px solid var(--border, ButtonBorder); border-radius: .45rem; background: var(--control, ButtonFace); }
button:not(:disabled), select { cursor: pointer; }
button:hover:not(:disabled), button[aria-pressed=true] { background: var(--hover, ButtonFace); border-color: var(--accent, Highlight); }
button:disabled { opacity: .48; }
:focus-visible { outline: 2px solid var(--accent, Highlight); outline-offset: -2px; }
.stage { position: relative; overflow: hidden; }
canvas { width: 100%; height: 100%; display: block; touch-action: none; cursor: grab; }
canvas:active { cursor: grabbing; }
.status { position: absolute; inset: 0; display: grid; place-items: center; white-space: pre-wrap; overflow-wrap: anywhere; padding: 1rem; text-align: center; color: var(--muted, CanvasText); pointer-events: none; }
[hidden] { display: none !important; }
.footer { border-top: 1px solid var(--border, ButtonBorder); max-height: 45dvh; overflow: auto; }
.footer select { max-width: min(100%, 22rem); }
.dimensions { color: var(--muted, CanvasText); font-variant-numeric: tabular-nums; }
.explode { display: inline-flex; align-items: center; gap: .35rem; max-width: 100%; }
.explode input { width: 6rem; min-width: 0; accent-color: var(--accent, Highlight); }
</style></head>
<body><header class="bar" id="camera" hidden><button type="button" id="fit">Fit</button><select id="views" aria-label="Camera view"></select><button type="button" id="reset">Reset</button></header>
<main id="stage" class="stage"><div id="status" class="status" role="status">Preparing scene…</div></main>
<footer class="bar footer" id="actions" hidden>
<select id="parts" aria-label="Select part"></select><select id="layers" aria-label="Show layer"></select>
<button id="hide" disabled>Hide</button><button id="isolate" disabled aria-pressed="false">Isolate</button><button id="show" disabled>Show all</button>
<label class="explode" id="explode-control" hidden>Explode <input id="explode" type="range" min="0" max="100" value="0"></label>
<output class="dimensions" id="dimensions" hidden></output></footer>
<script nonce="${nonce}">{
  const runtime = document.createElement("script");
  runtime.nonce = document.currentScript.nonce;
  runtime.textContent = ${script};
  document.head.append(runtime);
}</script></body></html>`;
}
