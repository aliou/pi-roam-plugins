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
  return `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[name]}"/></svg>`;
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
    <button type="button" class="list-button" id="home">Home <kbd>4</kbd></button>
    <button type="button" class="list-button" id="fit">Fit <kbd>F</kbd></button>
    <button type="button" class="list-button" id="reset">Reset</button>
    <div class="details" id="standard-views">
      <h3 id="standard-views-heading">Standard views</h3>
      <div class="segments" role="group" aria-labelledby="standard-views-heading">
        <button type="button" id="top">Top</button>
        <button type="button" id="front">Front</button>
        <button type="button" id="right">Right</button>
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
    <div class="segments" id="display-modes" role="group" aria-label="Model opacity">
      <button type="button" id="solid" aria-pressed="true">Solid</button>
      <button type="button" id="transparent" aria-pressed="false">Transparent</button>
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
  color: var(--semantic-color-text-primary, CanvasText);
  background: var(--semantic-color-background-canvas, Canvas);
  --tools-top: 8px;
  --tools-bottom: 8px;
  --tools-side: ${floatingChromeInsets.side}px;
  --tools-popup-offset: ${floatingChromeInsets.popupOffset}px;
  --control-size: var(--semantic-dimension-size-small, 28px);
  --icon-size: var(--semantic-dimension-size-icon, 16px);
  --control-radius: var(--semantic-dimension-radius-small, 4px);
}
:root[data-studio-floating-chrome] {
  --tools-top: ${floatingChromeInsets.toolbarTop}px;
  --tools-bottom: ${floatingChromeInsets.bottom}px;
}
* { box-sizing: border-box; }
body { margin: 0; height: 100dvh; overflow: hidden; font: var(--semantic-typography-ui-secondary, 13px/1.35 system-ui, sans-serif); }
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
  background: var(--semantic-color-border-primary);
}
.wipe-versions {
  position: absolute;
  inset: 0 0 auto;
  display: grid;
  grid-template-columns: minmax(0, var(--wipe-split)) minmax(0, 1fr);
  color: var(--semantic-color-text-secondary);
  font: var(--semantic-typography-ui-tertiary, inherit);
  font-variant-numeric: tabular-nums;
}
.wipe-versions > div {
  display: flex;
  overflow: clip;
}
.wipe-versions > div:last-child { justify-content: flex-end; }
.wipe-versions span {
  display: flex;
  flex: none;
  align-items: center;
  gap: 6px;
  margin-inline: var(--tools-side);
  border: 1px solid var(--semantic-color-border-edge, ButtonBorder);
  border-radius: var(--control-radius);
  padding: 4px 8px;
  background: var(--semantic-color-background-surface, Canvas);
}
.wipe-versions span::before {
  content: "";
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--semantic-color-icon-information);
}
#wipe-earlier::before { background: var(--semantic-color-icon-secondary); }
.wipe-divider {
  position: absolute;
  top: 74%;
  left: clamp(20px, var(--wipe-split), calc(100% - 20px));
  transform: translate(-50%, -50%);
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  border: 1px solid var(--semantic-color-border-edge, ButtonBorder);
  border-radius: var(--control-radius);
  background: var(--semantic-color-background-surface, Canvas);
  color: var(--semantic-color-icon-primary);
  cursor: ew-resize;
  touch-action: none;
  pointer-events: auto;
}
.wipe-divider:hover { background: var(--semantic-color-background-fill-secondary, ButtonFace); }
.wipe-divider svg { pointer-events: none; }
canvas { width: 100%; height: 100%; display: block; touch-action: none; cursor: grab; }
canvas:active { cursor: grabbing; }
.status { position: absolute; inset: 0; display: grid; place-items: center; white-space: pre-wrap; overflow-wrap: anywhere; padding: 1rem; text-align: center; color: var(--semantic-color-text-secondary, CanvasText); pointer-events: none; }
[hidden] { display: none !important; }
button, select { font: inherit; color: inherit; min-width: 0; border: 0; border-radius: var(--control-radius); background: transparent; }
button, select, input { cursor: pointer; }
button { min-height: var(--control-size); padding: 4px 8px; }
button:disabled { cursor: default; opacity: 0.55; }
button:hover:where(:not(:disabled, [aria-disabled=true])) { background: var(--semantic-color-background-fill-ghost-neutral-hover, ButtonFace); }
button:is([aria-expanded=true], [aria-pressed=true], :active:where(:not(:disabled, [aria-disabled=true]))) { background: var(--semantic-color-background-fill-ghost-neutral-active, ButtonFace); }
:focus-visible { outline: 2px solid var(--semantic-color-focus-ring, Highlight); outline-offset: -2px; }
input { accent-color: var(--semantic-color-background-fill-selected, Highlight); margin: 0; }
svg { width: var(--icon-size); height: var(--icon-size); flex: none; }
h2, h3 { margin: 0; font: inherit; }
h2 { margin: 2px 8px 6px; }
h3, kbd { color: var(--semantic-color-text-secondary, CanvasText); font: var(--semantic-typography-ui-tertiary, inherit); }
h3 { margin: 0 8px 4px; }
kbd { padding: 0 4px; border: 1px solid var(--semantic-color-border-secondary, ButtonBorder); border-radius: var(--control-radius); }
.tools, .panel {
  position: absolute;
  right: var(--tools-side);
  background: var(--semantic-color-background-surface, Canvas);
  border: 1px solid var(--semantic-color-border-edge, ButtonBorder);
  border-radius: var(--control-radius);
}
.tools {
  top: var(--tools-top);
  display: flex;
  align-items: center;
  gap: 2px;
  padding: 3px;
}
#parts-trigger { padding-inline: 10px; }
.icon { display: grid; place-items: center; flex: none; width: var(--control-size); padding: 0; color: var(--semantic-color-icon-primary); }
.divider { height: var(--icon-size); width: 1px; background: var(--semantic-color-border-secondary); margin: 0 2px; }
.panel {
  top: calc(var(--tools-top) + var(--tools-popup-offset));
  width: min(288px, calc(100% - 2 * var(--tools-side)));
  max-height: max(0px, calc(100dvh - var(--tools-top) - var(--tools-popup-offset) - var(--tools-bottom)));
  overflow: auto;
  padding: 8px;
  overscroll-behavior: contain;
  box-shadow: var(--semantic-shadow-popup, none);
}
#parts-panel { width: min(332px, max(168px, 49vw), calc(100vw - 2 * var(--tools-side))); }
.list-button { display: flex; justify-content: space-between; align-items: center; text-align: left; width: 100%; }
.details { border-top: 1px solid var(--semantic-color-border-secondary); margin-top: 6px; padding-top: 6px; }
.setting, .range-row { min-height: var(--control-size); display: flex; align-items: center; gap: 8px; color: var(--semantic-color-text-secondary, CanvasText); margin-inline: 8px; }
.setting { justify-content: space-between; flex-wrap: wrap; }
.setting button, .setting output, .range-row output { color: var(--semantic-color-text-primary, CanvasText); }
.setting output, .range-row output { font-variant-numeric: tabular-nums; text-align: right; }
.setting select { padding: 4px; max-width: 100%; }
.setting select, .segments { background: var(--semantic-color-background-fill-secondary, ButtonFace); border-radius: var(--control-radius); }
.range-row output { min-width: 4ch; }
.range-row input { flex: 1; min-width: 0; }
.segments { display: flex; }
.segments button { flex: 1 1 auto; }
.segments:has(button[aria-pressed]) { padding: var(--semantic-dimension-space-padding-xx-small, 2px); }
.segments button[aria-pressed] {
  background: var(--semantic-color-background-fill-secondary, ButtonFace);
  color: var(--semantic-color-text-on-secondary-fill, ButtonText);
}
.segments button[aria-pressed=true] {
  background: var(--semantic-color-background-canvas, Canvas);
  color: var(--semantic-color-text-primary, CanvasText);
}
#display-modes { margin-bottom: 6px; }
.part-list { list-style: none; padding: 0; margin: 0; }
.part-row { display: flex; gap: 2px; align-items: center; border-radius: var(--semantic-dimension-radius-medium, var(--control-radius)); }
.part-row:hover, .part-row:focus-within { background: var(--semantic-color-background-fill-ghost-neutral-hover); }
.part-row[data-selected=true] { background: var(--semantic-color-background-fill-ghost-neutral-active); }
.part-name { display: flex; flex: 1; align-items: center; gap: 8px; text-align: left; }
.part-name:is(:hover, :active, [aria-pressed=true]) { background: transparent; }
.part-label { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.part-row[data-visible=false] .part-name { color: var(--semantic-color-text-secondary); }
.part-row .icon { color: var(--semantic-color-icon-secondary); }
.part-row .icon:hover, .part-row .icon[aria-pressed=true] { color: var(--semantic-color-icon-primary); }
.part-row .icon[aria-disabled=true]:not([aria-pressed=true]) { opacity: 0.55; cursor: default; }
.swatch { width: 10px; height: 10px; flex: none; border-radius: var(--control-radius); border: 1px solid var(--semantic-color-border-edge, ButtonBorder); }
`;
