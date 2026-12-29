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
      parent.postMessage("ad.builds.accepted","*");
      SceneFrame.mount(${args},event.data.scene);
    });
    parent.postMessage("ad.builds.ready","*");`,
  ).replaceAll("<", "\\u003c");

  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; connect-src 'none'; script-src 'nonce-${nonce}'; worker-src blob:; style-src 'nonce-${nonce}'; base-uri 'none'; form-action 'none'">
<meta name="viewport" content="width=device-width, initial-scale=1">
<style nonce="${nonce}">
:root { color-scheme: dark; font: 13px/1.4 system-ui, sans-serif; color: #eef2f8; background: #151a22; }
* { box-sizing: border-box; }
body { margin: 0; height: 100dvh; display: grid; grid-template-rows: auto minmax(0, 1fr) auto; }
.bar { display: flex; align-items: center; gap: .45rem; padding: .65rem .8rem; background: #1d2430; min-width: 0; }
.heading { flex: none; font-weight: 650; letter-spacing: .04em; }
.views { display: flex; gap: .35rem; min-width: 0; overflow-x: auto; margin-inline-end: auto; }
button, select { font: inherit; color: inherit; padding: .3rem .6rem; border: 1px solid #485467; border-radius: .45rem; background: #252e3d; white-space: nowrap; }
button:not(:disabled), select { cursor: pointer; }
button:hover:not(:disabled), button[aria-pressed=true] { background: #384b65; border-color: #9abcf2; }
button:disabled { opacity: .48; }
:focus-visible { outline: 2px solid #a9c8ff; outline-offset: -2px; }
.stage { position: relative; overflow: hidden; }
canvas { width: 100%; height: 100%; display: block; touch-action: none; cursor: grab; }
canvas:active { cursor: grabbing; }
.status { position: absolute; inset: 0; display: grid; place-items: center; white-space: pre-wrap; overflow-wrap: anywhere; padding: 1rem; text-align: center; color: #c6d1e2; pointer-events: none; }
[hidden] { display: none !important; }
.footer { flex-wrap: wrap; border-top: 1px solid #303a4b; }
.footer select { min-width: 0; max-width: min(45vw, 22rem); }
.hint { color: #b6c3d6; margin-inline-start: auto; font-size: .85rem; }
@media (max-width: 480px) { .hint, .heading { display: none; } }
</style></head>
<body><header class="bar"><span class="heading">Scene · mm</span><nav id="views" class="views" aria-label="Camera views"></nav><button id="reset" disabled>Reset</button></header>
<main id="stage" class="stage"><div id="status" class="status" role="status">Preparing scene…</div></main>
<footer class="bar footer" id="actions" hidden>
<select id="parts" aria-label="Select part"></select><select id="layers" aria-label="Show layer"></select>
<button id="hide" disabled>Hide</button><button id="isolate" disabled aria-pressed="false">Isolate</button><button id="show" disabled>Show all</button>
<span class="hint">Drag to orbit · Scroll or pinch to zoom</span></footer>
<script nonce="${nonce}">{
  const runtime = document.createElement("script");
  runtime.nonce = document.currentScript.nonce;
  runtime.textContent = ${script};
  document.head.append(runtime);
}</script></body></html>`;
}
