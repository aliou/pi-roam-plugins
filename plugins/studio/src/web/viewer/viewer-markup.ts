import { floatingChromeInsets } from "./chrome-insets.ts";

export const icons = {
  views: "M12 2.5 3 7.4v9.2l9 4.9 9-4.9V7.4ZM3 7.4l9 5 9-5M12 12.4v9.1",
  explode: "M4 7l8-4 8 4-8 4-8-4Zm0 5 8 4 8-4M4 17l8 4 8-4",
  section: "M12 3 5 7v10l7 4 7-4V7ZM16 2 8 22",
  display: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM15 6a6.7 6.7 0 0 1 0 12",
  eye: "M2 12s3.7-6 10-6 10 6 10 6-3.7 6-10 6S2 12 2 12Zm13 0a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z",
  eyeOff:
    "M3 3l18 18M10.6 6.1 12 6c6.3 0 10 6 10 6a19 19 0 0 1-3.1 3.4M6.3 7.8A18 18 0 0 0 2 12s3.7 6 10 6c1.4 0 2.7-.3 3.8-.8M9.9 9.9a3 3 0 0 0 4.2 4.2",
  isolate: "M9 3H3v6m12-6h6v6M3 15v6h6m12-6v6h-6M9 9h6v6H9Z",
};

export function icon(name: keyof typeof icons) {
  return `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[name]}"/></svg>`;
}

function trigger(
  id: "views" | "explode" | "section" | "display",
  label: string,
) {
  return `<button type="button" class="icon" id="${id}-trigger" aria-label="${label}" title="${label}" aria-controls="${id}-panel" aria-expanded="false">${icon(id)}</button>`;
}

export const viewerMarkup = `<div id="cad-wipe" class="wipe" hidden>
  <div class="wipe-versions"><div><span id="wipe-earlier"></span></div><div><span id="wipe-selected"></span></div></div>
  <div id="wipe-divider" class="wipe-divider" role="slider" tabindex="0" aria-label="Version comparison divider" aria-valuemin="0" aria-valuemax="100" aria-valuenow="50">
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="m9 8-4 4 4 4m6-8 4 4-4 4"/></svg>
  </div>
</div>
<div id="viewer-controls" hidden>
  <div class="tools" role="group" aria-label="Viewer controls">
    ${trigger("views", "Views")}
    ${trigger("explode", "Explode")}
    ${trigger("section", "Section")}
    ${trigger("display", "Display")}
    <span class="divider" aria-hidden="true"></span>
    <button type="button" id="parts-trigger" aria-controls="parts-panel" aria-expanded="false">Parts</button>
  </div>
  <section class="panel" id="views-panel" aria-labelledby="views-heading" hidden>
    <h2 id="views-heading">Views</h2>
    <div class="view-layout">
      <div class="view-actions">
        <button type="button" class="list-button" id="home">Home <kbd>4</kbd></button>
        <button type="button" class="list-button" id="fit">Fit <kbd>F</kbd></button>
        <button type="button" class="list-button" id="reset">Reset</button>
      </div>
      <div class="view-cube" id="view-cube" role="group" aria-label="Standard views">
        <button type="button" id="top" class="face face-top">Top</button>
        <button type="button" id="front" class="face face-front">Front</button>
        <button type="button" id="right" class="face face-right">Right</button>
      </div>
    </div>
    <div class="details" id="named-views" hidden>
      <h3>Named views</h3>
      <div id="view-list"></div>
    </div>
  </section>
  <section class="panel" id="explode-panel" aria-labelledby="explode-heading" hidden>
    <h2 id="explode-heading">Explode</h2>
    <label class="range-row" for="explode">Amount <output id="explode-value" for="explode" aria-hidden="true">0%</output><input id="explode" type="range" min="0" max="100" value="0" aria-valuetext="0%"></label>
  </section>
  <section class="panel" id="section-panel" aria-labelledby="section-heading" hidden>
    <h2 id="section-heading">Section</h2>
    <label class="setting">Show section <input type="checkbox" id="cut-enabled"></label>
    <div class="setting" id="cut-settings" hidden>Axis
      <div class="segments" role="group" aria-label="Section axis">
        <button type="button" id="cut-x" aria-pressed="false">X</button>
        <button type="button" id="cut-y" aria-pressed="false">Y</button>
        <button type="button" id="cut-z" aria-pressed="true">Z</button>
      </div>
      <button type="button" id="cut-flip" aria-pressed="false">Flip</button>
    </div>
    <label class="range-row" id="cut-position" for="cut" hidden>Position <output id="cut-value" for="cut" aria-hidden="true">50%</output><input id="cut" type="range" min="0" max="100" value="50" aria-valuetext="50%"></label>
  </section>
  <section class="panel" id="display-panel" aria-labelledby="display-heading" hidden>
    <h2 id="display-heading">Display</h2>
    <div class="display-modes" id="display-modes" role="group" aria-label="Model opacity">
      <button type="button" id="solid" aria-pressed="true">${icon("views")}Solid</button>
      <button type="button" id="transparent" aria-pressed="false">${icon("views")}Transparent</button>
    </div>
    <label class="setting" id="edge-setting">Show edges <input type="checkbox" id="edges" checked></label>
    <label class="setting">Floor grid <input type="checkbox" id="grid" checked></label>
  </section>
  <section class="panel" id="parts-panel" aria-label="Parts" hidden>
    <label class="setting" id="layer-setting" hidden>Layer <select id="layers"></select></label>
    <ul class="part-list" id="part-list"></ul>
    <div class="details" id="part-dimensions" hidden>
      <div class="setting"><span>Overall size</span><output id="assembly-size"></output></div>
      <div class="setting" id="selected-size-row" hidden><span>Part size</span><output id="selected-size"></output></div>
    </div>
    <div class="details" id="visibility-actions" hidden>
      <button type="button" id="exit-isolation" hidden>Exit isolation</button>
      <button type="button" id="show" hidden>Show all</button>
    </div>
    <div class="details" id="parameter-actions" hidden>
      <button type="button" id="open-parameters" aria-haspopup="dialog">Parameters</button>
    </div>
  </section>
</div>`;

export const viewerStyles = `
:root {
  color-scheme: light dark;
  font: 13px/1.35 system-ui, sans-serif;
  color: var(--text, CanvasText);
  background: var(--canvas, Canvas);
  --tools-top: 8px;
  --tools-bottom: 8px;
  --tools-side: ${floatingChromeInsets.side}px;
  --tools-popup-offset: ${floatingChromeInsets.popupOffset}px;
}
:root[data-studio-floating-chrome] {
  --tools-top: ${floatingChromeInsets.toolbarTop}px;
  --tools-bottom: ${floatingChromeInsets.bottom}px;
}
* { box-sizing: border-box; }
body { margin: 0; height: 100dvh; overflow: hidden; }
.stage { position: relative; width: 100%; height: 100%; }
.wipe {
  position: absolute;
  inset: var(--tools-top) 0 0;
  pointer-events: none;
}
.wipe::before {
  content: "";
  position: absolute;
  inset: 0 auto 0 var(--wipe-split);
  width: 1px;
  transform: translateX(-50%);
  background: color-mix(in srgb, var(--text) 45%, transparent);
}
.wipe-versions {
  position: absolute;
  inset: 10px 0 auto;
  display: grid;
  grid-template-columns: var(--wipe-split) minmax(0, 1fr);
  color: var(--muted);
  font-variant-numeric: tabular-nums;
}
.wipe-versions > div {
  display: flex;
  min-width: 0;
  overflow: hidden;
}
.wipe-versions > div:first-child { justify-content: flex-end; }
.wipe-versions span {
  display: flex;
  flex: none;
  align-items: center;
  gap: 6px;
  border: 1px solid var(--border);
  border-radius: 8px;
  margin-inline: 8px;
  padding: 4px 8px;
  background: var(--surface);
}
.wipe-versions span::before {
  content: "";
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--positive);
}
#wipe-earlier::before { background: var(--negative); }
.wipe-divider {
  position: absolute;
  top: 74%;
  left: clamp(20px, var(--wipe-split), calc(100% - 20px));
  transform: translate(-50%, -50%);
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  border: 1px solid var(--border);
  border-radius: 50%;
  background: var(--surface);
  box-shadow: 0 2px 6px color-mix(in srgb, var(--text) 12%, transparent);
  cursor: ew-resize;
  touch-action: none;
  pointer-events: auto;
}
.wipe-divider:hover { background: var(--hover); }
.wipe-divider svg { pointer-events: none; }
canvas { width: 100%; height: 100%; display: block; touch-action: none; cursor: grab; }
canvas:active { cursor: grabbing; }
.status { position: absolute; inset: 0; display: grid; place-items: center; white-space: pre-wrap; overflow-wrap: anywhere; padding: 1rem; text-align: center; color: var(--muted, CanvasText); pointer-events: none; }
[hidden] { display: none !important; }
button, select { font: inherit; color: inherit; min-width: 0; border: 0; border-radius: 6px; background: transparent; }
button, select, input { cursor: pointer; }
button { min-height: 28px; padding: 4px 8px; }
button:disabled { cursor: default; opacity: 0.55; }
button:hover:not(:disabled), button[aria-expanded=true], button[aria-pressed=true] { background: var(--hover, ButtonFace); }
:focus-visible { outline: 2px solid var(--accent, Highlight); outline-offset: -2px; }
input { accent-color: var(--accent, Highlight); margin: 0; }
svg { width: 18px; height: 18px; flex: none; }
h2, h3 { margin: 0; font: inherit; }
h2 { margin: 3px 4px 8px; }
h3 { color: var(--muted, CanvasText); margin: 0 4px 4px; }
kbd { color: var(--muted, CanvasText); padding: 0 4px; border: 1px solid var(--border, ButtonBorder); border-radius: 4px; }
.tools, .panel {
  position: absolute;
  right: var(--tools-side);
  background: var(--surface, Canvas);
  border: 1px solid var(--border, ButtonBorder);
  border-radius: 12px;
  box-shadow: 0 2px 6px color-mix(in srgb, var(--text, CanvasText) 8%, transparent);
}
.tools {
  top: var(--tools-top);
  display: flex;
  align-items: center;
  gap: 2px;
  padding: 3px;
  background: color-mix(in srgb, var(--surface, Canvas) 72%, var(--canvas, Canvas));
}
#parts-trigger { padding-inline: 10px; }
.icon { display: grid; place-items: center; width: 28px; padding: 0; }
.divider { height: 15px; width: 1px; background: var(--border, ButtonBorder); margin: 0 2px; }
.panel {
  top: calc(var(--tools-top) + var(--tools-popup-offset));
  width: min(288px, calc(100% - 2 * var(--tools-side)));
  max-height: max(0px, calc(100dvh - var(--tools-top) - var(--tools-popup-offset) - var(--tools-bottom)));
  overflow: auto;
  padding: 8px;
  overscroll-behavior: contain;
  box-shadow: 0 3px 12px color-mix(in srgb, var(--text, CanvasText) 9%, transparent);
}
#parts-panel { width: min(332px, max(168px, 49vw), calc(100vw - 2 * var(--tools-side))); }
.view-layout, .display-modes { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; }
.view-layout { align-items: start; }
.view-actions { display: grid; }
.list-button { display: flex; justify-content: space-between; align-items: center; text-align: left; width: 100%; }
.view-cube { position: relative; isolation: isolate; width: 118px; height: 118px; justify-self: center; }
.face { position: absolute; inset: 0; border-radius: 0; }
.face-top {
  clip-path: polygon(50% 5%, 94% 24%, 50% 44%, 6% 24%);
  padding-bottom: 60px;
  background: color-mix(in srgb, var(--text, CanvasText) 12%, var(--surface, Canvas));
}
.face-front {
  clip-path: polygon(6% 24%, 50% 44%, 50% 94%, 6% 73%);
  padding: 28px 50% 0 0;
  background: color-mix(in srgb, var(--text, CanvasText) 19%, var(--surface, Canvas));
}
.face-right {
  clip-path: polygon(50% 44%, 94% 24%, 94% 73%, 50% 94%);
  padding: 28px 0 0 50%;
  background: color-mix(in srgb, var(--text, CanvasText) 25%, var(--surface, Canvas));
}
.face:hover, .face:focus-visible { background: color-mix(in srgb, var(--accent, Highlight) 28%, var(--surface, Canvas)); }
.details { border-top: 1px solid var(--border, ButtonBorder); margin-top: 6px; padding-top: 6px; }
.setting, .range-row { min-height: 30px; display: flex; align-items: center; gap: 8px; color: var(--muted, CanvasText); margin-inline: 4px; }
.setting { justify-content: space-between; }
.setting output, .range-row output { color: var(--text, CanvasText); font-variant-numeric: tabular-nums; text-align: right; }
.setting select { background: var(--control, ButtonFace); padding: 4px; max-width: 72%; }
.range-row output { background: var(--control, ButtonFace); border-radius: 6px; padding: 4px; min-width: 4ch; }
.range-row input { flex: 1; min-width: 0; }
.segments { display: flex; background: var(--control, ButtonFace); border-radius: 6px; }
.display-modes { margin-bottom: 6px; }
.display-modes button { display: grid; place-items: center; gap: 4px; background: var(--control, ButtonFace); }
.display-modes button[aria-pressed=true] { box-shadow: inset 0 0 0 1px var(--accent, Highlight); background: var(--hover, ButtonFace); }
.display-modes svg { width: 30px; height: 30px; }
#transparent svg { opacity: 0.5; }
.part-list { list-style: none; padding: 0; margin: 0; }
.part-row { display: flex; gap: 2px; align-items: center; border-radius: 6px; }
.part-row:hover, .part-row:focus-within { background: var(--control, ButtonFace); }
.part-row[data-selected=true] { background: color-mix(in srgb, var(--accent, Highlight) 18%, var(--surface, Canvas)); }
.part-name { display: flex; flex: 1; align-items: center; gap: 8px; text-align: left; }
.part-label { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.part-row[data-visible=false] .part-name { color: var(--muted, CanvasText); }
.part-row .icon { color: var(--muted, CanvasText); }
.part-row .icon:hover, .part-row .icon[aria-pressed=true] { color: var(--text, CanvasText); }
.part-row .icon[aria-disabled=true]:not([aria-pressed=true]) { opacity: 0.55; cursor: default; }
.swatch { width: 11px; height: 11px; flex: none; border-radius: 3px; border: 1px solid var(--border, ButtonBorder); }
`;
