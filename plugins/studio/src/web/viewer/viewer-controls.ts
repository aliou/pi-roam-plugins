import { icon } from "./viewer-markup.ts";

const panels = ["views", "explode", "section", "display", "parts"] as const;
const cutAxes = ["x", "y", "z"] as const;
export type SectionAxis = (typeof cutAxes)[number];

type Actions = {
  home: () => void;
  fit: () => void;
  reset: () => void;
  top: () => void;
  front: () => void;
  right: () => void;
  openParameters: () => void;
  pick: (id: string) => void;
  hide: (id: string) => void;
  isolate: (id: string) => void;
  exitIsolation: () => void;
  show: () => void;
  layer: (index: number) => void;
  explode: (amount: number) => void;
  display: (transparent: boolean, edges: boolean, grid: boolean) => void;
  section: (
    enabled: boolean,
    axis: SectionAxis,
    offset: number,
    flip: boolean,
  ) => void;
  frameParts: (open: boolean) => void;
};

function node<T extends HTMLElement>(id: string) {
  const element = document.querySelector<T>(`#${id}`);
  if (!element) throw new Error(`Missing viewer control: ${id}`);
  return element;
}

function press(element: HTMLElement, pressed: boolean) {
  element.setAttribute("aria-pressed", String(pressed));
}

export function createViewerControls(cad: boolean, actions: Actions) {
  const host = node("viewer-controls");
  const buttons = panels.map((name) => ({
    name,
    trigger: node<HTMLButtonElement>(`${name}-trigger`),
    panel: node(`${name}-panel`),
  }));
  let active: (typeof buttons)[number] | undefined;
  function open(next: typeof active) {
    const wasParts = active?.name === "parts";
    active = next;
    for (const button of buttons) {
      button.panel.hidden = button !== active;
      button.trigger.setAttribute("aria-expanded", String(button === active));
    }
    const isParts = active?.name === "parts";
    if (wasParts !== isParts) actions.frameParts(isParts);
  }
  for (const button of buttons) {
    button.trigger.onclick = () => open(button === active ? undefined : button);
  }
  function close(restoreFocus: boolean) {
    if (!active) return false;
    const trigger = active.trigger;
    open(undefined);
    if (restoreFocus) trigger.focus();
    return true;
  }
  function dismiss(event: Event) {
    if (active?.name === "parts") return;
    if (event.target instanceof Node && !host.contains(event.target))
      close(false);
  }
  document.addEventListener("pointerdown", dismiss);
  host.onkeydown = (event) => {
    if (event.key === "Escape" && close(true)) event.preventDefault();
  };

  for (const id of [
    "home",
    "fit",
    "reset",
    "top",
    "front",
    "right",
    "show",
  ] as const)
    node(id).onclick = actions[id];
  node("standard-views").hidden = !cad;

  const explode = node<HTMLInputElement>("explode");
  const explodeValue = node<HTMLOutputElement>("explode-value");
  explode.oninput = () => {
    explodeValue.value = `${explode.value}%`;
    explode.setAttribute("aria-valuetext", explodeValue.value);
    actions.explode(explode.valueAsNumber);
  };

  const edges = node<HTMLInputElement>("edges");
  const grid = node<HTMLInputElement>("grid");
  const solid = node("solid");
  const transparent = node("transparent");
  let ghosted = false;
  function display() {
    press(solid, !ghosted);
    press(transparent, ghosted);
    actions.display(ghosted, edges.checked, grid.checked);
  }
  solid.onclick = () => {
    ghosted = false;
    display();
  };
  transparent.onclick = () => {
    ghosted = true;
    display();
  };
  edges.onchange = grid.onchange = display;
  node("edge-setting").hidden = !cad;
  node("display-modes").hidden = !cad;

  const cut = node<HTMLInputElement>("cut");
  const cutEnabled = node<HTMLInputElement>("cut-enabled");
  const cutValue = node<HTMLOutputElement>("cut-value");
  const cutFlip = node("cut-flip");
  const cutSettings = node("cut-settings");
  const cutPosition = node("cut-position");
  let axis: SectionAxis = "z";
  let flipped = false;
  const axisButtons = cutAxes.map((id) => ({ id, button: node(`cut-${id}`) }));
  function section() {
    cutSettings.hidden = cutPosition.hidden = !cutEnabled.checked;
    cutValue.value = `${cut.value}%`;
    cut.setAttribute("aria-valuetext", cutValue.value);
    for (const item of axisButtons) press(item.button, item.id === axis);
    press(cutFlip, flipped);
    actions.section(cutEnabled.checked, axis, cut.valueAsNumber, flipped);
  }
  for (const { id, button } of axisButtons) {
    button.onclick = () => {
      axis = id;
      section();
    };
  }
  cutFlip.onclick = () => {
    flipped = !flipped;
    section();
  };
  cut.oninput = cutEnabled.onchange = section;
  node("section-trigger").hidden = !cad;

  const layers = node<HTMLSelectElement>("layers");
  layers.onchange = () => actions.layer(layers.selectedIndex - 1);
  const list = node("part-list");
  const dimensions = node("part-dimensions");
  const assemblySize = node<HTMLOutputElement>("assembly-size");
  const selectedSize = node<HTMLOutputElement>("selected-size");
  const sizeRow = node("selected-size-row");
  const visibilityActions = node("visibility-actions");
  const parameterActions = node("parameter-actions");
  node("open-parameters").onclick = () => {
    if (active?.name !== "parts" || parameterActions.hidden) return;
    close(false);
    actions.openParameters();
  };
  const showAll = node("show");
  const exitIsolation = node("exit-isolation");
  exitIsolation.onclick = actions.exitIsolation;
  const partsTrigger = node("parts-trigger");
  let rows = new Map<string, ReturnType<typeof partRow>>();
  const rowActions = ["pick", "isolate", "eye"] as const;
  let restoreRow:
    | { id: string; action: (typeof rowActions)[number] }
    | undefined;
  dimensions.hidden = !cad;

  function partRow(id: string, label: string, color: string) {
    const item = document.createElement("li");
    item.className = "part-row";
    const pick = document.createElement("button");
    pick.type = "button";
    pick.className = "part-name";
    pick.onclick = () => actions.pick(id);
    const swatch = document.createElement("span");
    swatch.className = "swatch";
    swatch.style.backgroundColor = color;
    const text = document.createElement("span");
    text.className = "part-label";
    text.textContent = label;
    pick.title = label;
    pick.append(swatch, text);

    const isolate = document.createElement("button");
    isolate.type = "button";
    isolate.className = "icon";
    isolate.innerHTML = icon("isolate");
    isolate.onclick = () => {
      if (isolate.getAttribute("aria-disabled") !== "true") actions.isolate(id);
    };
    const eye = document.createElement("button");
    eye.type = "button";
    eye.className = "icon";
    eye.onclick = () => {
      if (eye.getAttribute("aria-disabled") !== "true") actions.hide(id);
    };
    item.append(pick, isolate, eye);
    list.append(item);

    function update(
      selected: boolean,
      isolated: boolean,
      visible: boolean,
      eyeRestriction: string,
      canIsolate: boolean,
    ) {
      item.dataset.selected = String(selected);
      item.dataset.visible = String(visible);
      press(pick, selected);
      press(isolate, isolated);
      const isolateLabel = `Isolate ${label}`;
      isolate.title = isolated ? "Isolated" : isolateLabel;
      isolate.setAttribute("aria-label", isolateLabel);
      isolate.setAttribute("aria-disabled", String(!canIsolate));
      const eyeLabel = `${visible ? "Hide" : "Show"} ${label}`;
      eye.title = eyeRestriction ? `${eyeLabel} (${eyeRestriction})` : eyeLabel;
      eye.setAttribute("aria-disabled", String(Boolean(eyeRestriction)));
      if (eyeRestriction) eye.setAttribute("aria-description", eyeRestriction);
      else eye.removeAttribute("aria-description");
      if (eye.getAttribute("aria-label") === eyeLabel) return;
      eye.setAttribute("aria-label", eyeLabel);
      eye.innerHTML = icon(visible ? "eye" : "eyeOff");
    }
    return { update, pick, isolate, eye };
  }

  function focusPart(id?: string, action: "pick" | "isolate" | "eye" = "pick") {
    const row = (id ? rows.get(id) : undefined) ?? rows.values().next().value;
    (row?.[action] ?? partsTrigger).focus();
  }

  return {
    mount() {
      host.hidden = false;
    },
    setComparing(comparing: boolean) {
      if (comparing) close(false);
      host.hidden = comparing;
    },
    dispose() {
      document.removeEventListener("pointerdown", dismiss);
    },
    close,
    partsBounds() {
      return active?.name === "parts"
        ? active.panel.getBoundingClientRect()
        : undefined;
    },
    setParameters(enabled: boolean) {
      parameterActions.hidden = !enabled;
    },
    setMenusBlocked(blocked: boolean) {
      if (blocked) close(false);
      for (const { trigger } of buttons) trigger.disabled = blocked;
    },
    focusParts() {
      partsTrigger.focus();
    },
    reset() {
      explode.value = "0";
      explodeValue.value = "0%";
      explode.setAttribute("aria-valuetext", explodeValue.value);
      layers.selectedIndex = 0;
      cutEnabled.checked = false;
      cut.value = "50";
      axis = "z";
      flipped = false;
      section();
      ghosted = false;
      edges.checked = grid.checked = true;
      display();
    },
    setViews(views: { label: string; activate: () => void }[]) {
      node("named-views").hidden = !views.length;
      const list = node("view-list");
      for (const { label, activate } of views) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "list-button";
        button.textContent = label;
        button.onclick = activate;
        list.append(button);
      }
    },
    setLayers(labels: string[]) {
      layers.replaceChildren(
        new Option("All layers"),
        ...labels.map((label) => new Option(label)),
      );
      node("layer-setting").hidden = !labels.length;
    },
    resetLayer() {
      layers.selectedIndex = 0;
    },
    setParts(
      parts: { id: string; label: string; color: string }[],
      size: string,
    ) {
      const explodeButton = node("explode-trigger");
      explodeButton.hidden = !cad || parts.length < 2;
      if (explodeButton.hidden && active?.name === "explode") close(false);
      assemblySize.value = size;
      const focused = document.activeElement;
      for (const [id, row] of rows) {
        const action = rowActions.find((key) => row[key] === focused);
        if (action) {
          restoreRow = { id, action };
          break;
        }
      }
      list.replaceChildren();
      rows = new Map(
        parts.map(({ id, label, color }) => [id, partRow(id, label, color)]),
      );
      return rows;
    },
    updateParts(
      size: string,
      filtered: boolean,
      isolated: string,
      selected: string,
    ) {
      const focused = document.activeElement;
      sizeRow.hidden = !size;
      selectedSize.value = size;
      const wasIsolated = !exitIsolation.hidden;
      exitIsolation.hidden = !isolated;
      showAll.hidden = Boolean(isolated) || !filtered;
      visibilityActions.hidden = exitIsolation.hidden && showAll.hidden;
      layers.disabled = Boolean(isolated);
      if (restoreRow) {
        const { id, action } = restoreRow;
        restoreRow = undefined;
        if (rows.has(id)) focusPart(id, action);
        else focusPart(selected);
      } else if (
        (focused === showAll && showAll.hidden) ||
        (focused === exitIsolation && wasIsolated && exitIsolation.hidden)
      ) {
        focusPart(selected);
      }
    },
  };
}
