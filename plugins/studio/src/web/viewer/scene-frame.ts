import {
  Box2,
  Box3,
  Box3Helper,
  BufferGeometry,
  Color,
  DirectionalLight,
  HemisphereLight,
  LineBasicMaterial,
  Material,
  MathUtils,
  type Object3D,
  PerspectiveCamera,
  Raycaster,
  Scene,
  Sphere,
  SRGBColorSpace,
  Vector2,
  Vector3,
  WebGLRenderer,
} from "three";
import { OrbitControls } from "three/addons";
import type { CadWipe } from "../cad-comparison.ts";
import { createCadInspection } from "./cad-inspection.ts";
import { renderCadWipe } from "./cad-wipe.ts";
import {
  partsProjectionInset,
  setPartsProjection,
  updateCameraDepth,
} from "./camera-depth.ts";
import { createCameraMotion, createTransition } from "./camera-motion.ts";
import { createFloorGrid } from "./floor-grid.ts";
import { loadParts } from "./load-parts.ts";
import { loadScene } from "./load-scene.ts";
import { createPartSelection } from "./part-selection.ts";
import { createPartVisibility } from "./part-visibility.ts";
import { createViewerControls } from "./viewer-controls.ts";
import { viewerMarkup, viewerStyles } from "./viewer-markup.ts";
import { themeTokens, type ViewerTheme } from "./viewer-theme.ts";
import { createWipeDivider } from "./wipe-divider.ts";

export { renderThumbnail } from "../design-card/render-thumbnail.ts";

export type ViewerChrome = {
  floatingChrome: boolean;
  parameters: boolean;
  menusBlocked: boolean;
};

export function install(nonce: string) {
  const style = document.createElement("style");
  style.nonce = nonce;
  style.textContent = viewerStyles;
  document.head.append(style);
  document.body.insertAdjacentHTML("beforeend", viewerMarkup);
}

export async function mount(
  bundle: string,
  source: string,
  input: unknown,
  theme: ViewerTheme,
  chrome: ViewerChrome = {
    floatingChrome: false,
    parameters: false,
    menusBlocked: false,
  },
  comparison: CadWipe | null = null,
) {
  const status = document.getElementById("status");
  const cad = input !== undefined;
  let runtime: ReturnType<typeof showScene> | undefined;
  function report(error: unknown) {
    if (!status) return;
    status.textContent =
      error instanceof Error ? error.message : "Unable to display scene.";
    status.hidden = false;
  }
  function showParts(parts: unknown) {
    try {
      const model = loadParts(parts);
      if (runtime) runtime.replaceParts(model);
      else {
        runtime = showScene(model, model.parts);
        runtime.setParameters(chrome.parameters);
        runtime.setMenusBlocked(chrome.menusBlocked);
        runtime.applyGraphics(theme.graphics);
        parent.postMessage({ selectedPart: null }, "*");
        parent.postMessage("ad.studio.parts-ready", "*");
      }
      if (status) status.hidden = true;
    } catch (error) {
      report(error);
    }
  }
  function applyChrome(next: ViewerChrome) {
    chrome = next;
    document.documentElement.toggleAttribute(
      "data-studio-floating-chrome",
      chrome.floatingChrome,
    );
    runtime?.setParameters(cad && chrome.parameters);
    runtime?.setMenusBlocked(chrome.menusBlocked);
  }
  function showComparison(next: CadWipe | null) {
    if (!runtime) return;
    try {
      runtime.replaceComparison(next);
      if (status) status.hidden = true;
    } catch {
      runtime.replaceComparison(null);
      report(new Error("Could not compare these versions."));
    }
  }
  try {
    applyCssTheme(theme);
    applyChrome(chrome);
    function receive(event: MessageEvent) {
      if (event.source !== parent) return;
      if (event.data?.theme) {
        theme = event.data.theme;
        applyCssTheme(theme);
        runtime?.applyGraphics(theme.graphics);
      }
      if (event.data?.chrome) applyChrome(event.data.chrome);
      if (event.data === "ad.studio.focus-parts") runtime?.focusParts();
      if (!cad) return;
      if (event.data?.comparison === null) showComparison(null);
      if (event.data?.parts !== undefined) showParts(event.data.parts);
      if (event.data?.comparison) showComparison(event.data.comparison);
    }
    window.addEventListener("message", receive);
    window.addEventListener(
      "pagehide",
      () => window.removeEventListener("message", receive),
      { once: true },
    );
    if (cad) {
      showParts(input);
      if (comparison) showComparison(comparison);
      return;
    }
    const model = await loadScene(bundle, source);
    runtime = showScene(model, null);
    runtime.applyGraphics(theme.graphics);
    parent.postMessage({ selectedPart: null }, "*");
    if (status) status.hidden = true;
  } catch (error) {
    report(error);
  }
}

function applyCssTheme(theme: ViewerTheme) {
  const { style } = document.documentElement;
  style.colorScheme = theme.scheme;
  for (const token of themeTokens)
    style.setProperty(token, theme.css[token] ?? "");
}

function disposeModel(root: Object3D) {
  const resources = new Set<BufferGeometry | Material>();
  root.traverse((object) => {
    if ("geometry" in object && object.geometry instanceof BufferGeometry)
      resources.add(object.geometry);
    if (!("material" in object)) return;
    for (const material of [object.material].flat()) {
      if (material instanceof Material) resources.add(material);
    }
  });
  for (const resource of resources) resource.dispose();
}

function modelBounds(root: Object3D) {
  root.updateMatrixWorld(true);
  const bounds = new Box3().setFromObject(root);
  if (
    bounds.isEmpty() ||
    ![...bounds.min.toArray(), ...bounds.max.toArray()].every(Number.isFinite)
  )
    throw new Error("The scene has no finite geometry to frame.");
  return bounds;
}

function swatch(root: Object3D) {
  let color = "";
  root.traverse((node) => {
    if (color || !("material" in node)) return;
    for (const material of [node.material].flat()) {
      if (!(material instanceof Material) || !("color" in material)) continue;
      if (!(material.color instanceof Color)) continue;
      color = `#${material.color.getHexString()}`;
      break;
    }
  });
  return color;
}

function showScene(
  model: Awaited<ReturnType<typeof loadScene>>,
  cadParts: ReturnType<typeof loadParts>["parts"] | null,
) {
  let { root, parts } = model;
  const { views, layers } = model;
  const cad = cadParts !== null;
  const inspection = cad ? createCadInspection() : null;
  const stage = document.getElementById("stage");
  if (!stage) throw new Error("Missing viewer stage.");
  const bounds = modelBounds(root);
  const center = bounds.getCenter(new Vector3());
  let radius = Math.max(bounds.getBoundingSphere(new Sphere()).radius, 0.1);
  const scene = new Scene();
  const background = new Color();
  const selectionColor = new Color();
  scene.background = background;
  scene.add(
    root,
    cad
      ? new HemisphereLight(0xffffff, 0x7d7770, 1.65)
      : new HemisphereLight(0xe4eeff, 0x7d695b, 2),
  );
  const key = cad
    ? new DirectionalLight(0xffffff, 1.65)
    : new DirectionalLight(0xffefd7, 2.4);
  key.position.set(cad ? -3 : 3, 5, 4);
  const fill = cad
    ? new DirectionalLight(0xffffff, 0.65)
    : new DirectionalLight(0xb7d2ff, 1.1);
  fill.position.set(-4, 2, -3);
  scene.add(key, fill);

  const grid = createFloorGrid();
  const outline = new Box3Helper(new Box3());
  outline.visible = false;
  scene.add(grid.mesh, outline);

  const renderer = new WebGLRenderer({ antialias: true });
  renderer.localClippingEnabled = cad;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  const canvas = renderer.domElement;
  canvas.setAttribute(
    "aria-label",
    "3D view. Drag or Shift plus arrows to orbit. Scroll or press plus and minus to zoom. F fits visible parts. Escape clears selection.",
  );
  canvas.setAttribute("aria-keyshortcuts", "F Escape + - 4");
  canvas.tabIndex = 0;
  stage.prepend(canvas);
  canvas.addEventListener("webglcontextlost", (event) => {
    event.preventDefault();
    const status = document.getElementById("status");
    if (!status) return;
    status.textContent =
      "Graphics context lost. Reopen this scene to try again.";
    status.hidden = false;
  });

  const camera = new PerspectiveCamera(38, 1, radius / 1000, radius * 200);
  const controls = new OrbitControls(camera, canvas);
  controls.listenToKeyEvents(canvas);
  controls.minDistance = radius / 100;
  controls.maxDistance = radius * 100;
  const media = matchMedia("(prefers-reduced-motion: reduce)");
  const reduced = () => media.matches;
  const pose = { position: camera.position, target: controls.target };
  const motion = createCameraMotion(pose, aim, reduced, window);
  const projection = createTransition(window, reduced);
  const overview = cad ? new Vector3(1, 0.84, 1.25) : new Vector3(1, 0.7, 1.2);
  const homePadding = cad ? 1.22 : 1.12;
  let autoFit: { direction: Vector3; padding: number } | undefined;
  let aiming = false;
  let partsInset = 0;
  let comparison: {
    left: Object3D;
    right: Object3D;
    bounds: Box3;
    center: Vector3;
    radius: number;
  } | null = null;
  const divider = cad ? createWipeDivider(drawWipe) : null;

  function drawWipe() {
    if (!comparison || !divider) return;
    const showOutline = outline.visible;
    outline.visible = false;
    try {
      renderCadWipe(renderer, scene, camera, comparison, divider.fraction);
    } finally {
      outline.visible = showOutline;
    }
  }

  function render() {
    setPartsProjection(camera, partsInset);
    const framing = comparison ?? { bounds, center, radius };
    updateCameraDepth(camera, controls.target, framing.center, framing.radius);
    grid.place(
      controls.target,
      camera.position.distanceTo(controls.target),
      framing.radius,
      framing.bounds.min.y,
    );
    if (comparison) drawWipe();
    else renderer.render(scene, camera);
  }

  function measurePartsInset() {
    const panel = ui.partsBounds();
    if (!panel || !stage) return 0;
    const rect = stage.getBoundingClientRect();
    if (!rect.width || !rect.height) return 0;
    const x = (px: number) => ((px - rect.left) / rect.width) * 2 - 1;
    const y = (px: number) => 1 - ((px - rect.top) / rect.height) * 2;
    camera.updateMatrixWorld();
    const neutral = camera.clone();
    setPartsProjection(neutral, 0);
    neutral.updateProjectionMatrix();
    return partsProjectionInset(
      neutral,
      visibleBounds(),
      new Box2(
        new Vector2(x(panel.left), y(panel.bottom)),
        new Vector2(1, y(panel.top)),
      ),
    );
  }

  function frameParts(open: boolean) {
    const from = partsInset;
    const to = open ? measurePartsInset() : 0;
    if (from === to) {
      projection.cancel();
      return;
    }
    projection.run(220, (progress) => {
      partsInset = MathUtils.lerp(from, to, progress);
      render();
    });
  }

  controls.addEventListener("start", () => {
    motion.cancel();
    autoFit = undefined;
  });
  controls.addEventListener("change", () => {
    if (aiming) return;
    motion.cancel();
    autoFit = undefined;
    render();
  });

  function applyGraphics(colors: ViewerTheme["graphics"]) {
    background.setHex(colors.canvas, SRGBColorSpace);
    selectionColor.setHex(colors.selection, SRGBColorSpace);
    if (outline.material instanceof LineBasicMaterial)
      outline.material.color.copy(selectionColor);
    inspection?.highlight(selection.id, selectionColor);
    grid.setColors(colors.grid, colors.axis);
    render();
  }

  function aim(position: Vector3, target: Vector3) {
    camera.position.copy(position);
    controls.target.copy(target);
    const distance = position.distanceTo(target);
    controls.maxDistance = Math.max(controls.maxDistance, distance * 2);
    controls.minDistance = Math.min(controls.minDistance, distance);
    aiming = true;
    controls.update();
    aiming = false;
    render();
  }

  function fitAngle(aspect: number) {
    const vertical = (camera.fov * Math.PI) / 360;
    return Math.min(vertical, Math.atan(Math.tan(vertical) * aspect));
  }

  function visibleBounds() {
    const box = new Box3();
    for (const { object } of parts) {
      if (object.visible) box.expandByObject(object);
    }
    return box;
  }

  function fitVisible(direction: Vector3, padding: number, animate: boolean) {
    const box = comparison?.bounds ?? visibleBounds();
    const sphere = (box.isEmpty() ? bounds : box).getBoundingSphere(
      new Sphere(),
    );
    const distance =
      (Math.max(sphere.radius, 1e-6) * padding) /
      Math.sin(fitAngle(camera.aspect));
    controls.maxDistance = Math.max(
      (comparison?.radius ?? radius) * 100,
      distance * 2,
    );
    controls.minDistance = distance / 100;
    autoFit = { direction, padding };
    motion.move(
      direction.clone().setLength(distance).add(sphere.center),
      sphere.center,
      animate,
    );
  }

  const selection = createPartSelection((selectedPart) =>
    parent.postMessage({ selectedPart }, "*"),
  );
  const visibility = createPartVisibility();
  let layerIndex = -1;
  const inLayer = (id: string) => layers[layerIndex]?.ids.includes(id) ?? true;
  const byObject = new Map<Object3D, string>();
  const partById = new Map<string, (typeof parts)[number]>();
  const ui = createViewerControls(cad, {
    home: () => fitVisible(overview, homePadding, true),
    fit: () =>
      fitVisible(camera.position.clone().sub(controls.target), 1.12, true),
    reset: resetView,
    top: () => fitVisible(new Vector3(0, 1, 0.000001), homePadding, true),
    front: () => fitVisible(new Vector3(0, 0, 1), homePadding, true),
    right: () => fitVisible(new Vector3(1, 0, 0), homePadding, true),
    openParameters: () => parent.postMessage("ad.studio.open-parameters", "*"),
    pick: select,
    show: showAll,
    hide(id) {
      visibility.toggle(id, inLayer(id));
      updateVisibility();
    },
    isolate(id) {
      if (visibility.isolate(id, inLayer(id))) selection.select(id);
      updateVisibility();
    },
    exitIsolation() {
      visibility.exitIsolation();
      updateVisibility();
    },
    layer(index) {
      layerIndex = index;
      updateVisibility();
    },
    explode(amount) {
      inspection?.explode(amount);
      updateVisibility();
    },
    display(transparent, edges, floor) {
      grid.mesh.visible = floor;
      inspection?.display(transparent, edges);
      render();
    },
    section(enabled, axis, offset, flip) {
      inspection?.clip(enabled, axis, offset, flip);
      render();
    },
    frameParts,
  });
  ui.setLayers(layers.map(({ label }) => label));
  ui.setViews(
    views.map(({ label, position, target }) => ({
      label,
      activate() {
        autoFit = undefined;
        motion.move(new Vector3(...position), new Vector3(...target), true);
      },
    })),
  );

  function indexParts(next: typeof cadParts) {
    byObject.clear();
    partById.clear();
    for (const part of parts) {
      byObject.set(part.object, part.id);
      partById.set(part.id, part);
    }
    const size =
      next && inspection
        ? inspection.setParts(next, bounds, center, radius)
        : "";
    return ui.setParts(
      parts.map(({ id, label, object }) => ({
        id,
        label,
        color: swatch(object),
      })),
      size,
    );
  }
  let rows = indexParts(cadParts);

  function updateVisibility() {
    const selected = selection.id;
    for (const { id, object } of parts) {
      const inCurrentLayer = inLayer(id);
      const { visible, isolated, allowed } = visibility.state(
        id,
        inCurrentLayer,
      );
      object.visible = visible;
      rows
        .get(id)
        ?.update(
          id === selected,
          isolated,
          visible,
          allowed
            ? ""
            : visibility.isolation
              ? "Exit isolation first"
              : "Change layer first",
          visibility.canIsolate(id, inCurrentLayer),
        );
    }
    const active = partById.get(selected);
    const hasEdges = inspection?.highlight(selected, selectionColor);
    outline.visible = !hasEdges && (active?.object.visible ?? false);
    if (active && outline.visible) {
      outline.box.setFromObject(active.object);
      outline.visible = !outline.box.isEmpty();
    }
    ui.updateParts(
      inspection?.size(selected) ?? "",
      visibility.hasHidden || layerIndex >= 0,
      visibility.isolation,
      selected,
    );
    render();
  }

  function select(id: string) {
    selection.select(id);
    updateVisibility();
  }

  function showAll() {
    visibility.showAll();
    layerIndex = -1;
    ui.resetLayer();
    updateVisibility();
  }

  function resetView() {
    selection.select("");
    ui.reset();
    inspection?.explode(0);
    visibility.exitIsolation();
    showAll();
    fitVisible(overview, homePadding, true);
  }

  canvas.addEventListener("keydown", (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    switch (event.key.toLowerCase()) {
      case "4":
        fitVisible(overview, homePadding, true);
        break;
      case "f":
        fitVisible(camera.position.clone().sub(controls.target), 1.12, true);
        break;
      case "escape":
        if (!comparison && !ui.close(true)) select("");
        break;
      case "+":
        controls.dollyIn(0.85);
        break;
      case "-":
        controls.dollyOut(0.85);
        break;
      default:
        return;
    }
    event.preventDefault();
  });

  const ray = new Raycaster();
  let down: { id: number; x: number; y: number } | undefined;
  canvas.onpointerdown = (event) => {
    down =
      event.isPrimary && event.button === 0
        ? { id: event.pointerId, x: event.clientX, y: event.clientY }
        : undefined;
  };
  canvas.onpointercancel = () => {
    down = undefined;
  };
  canvas.onpointerup = (event) => {
    const start = down;
    down = undefined;
    if (
      comparison ||
      !start ||
      start.id !== event.pointerId ||
      Math.hypot(start.x - event.clientX, start.y - event.clientY) > 5
    )
      return;
    const rect = canvas.getBoundingClientRect();
    ray.setFromCamera(
      new Vector2(
        ((event.clientX - rect.left) / rect.width) * 2 - 1,
        1 - ((event.clientY - rect.top) / rect.height) * 2,
      ),
      camera,
    );
    const hits = ray.intersectObjects(
      parts
        .map(({ object }) => object)
        .filter((object) => object.visible)
        .concat(inspection?.cutFaces() ?? []),
      !cad,
    );
    for (const hit of hits) {
      if (
        inspection &&
        byObject.has(hit.object) &&
        !inspection.includes(hit.point)
      )
        continue;
      for (
        let node: typeof hit.object | null = hit.object;
        node?.visible;
        node = node.parent
      ) {
        const id = byObject.get(node);
        if (!id) continue;
        select(id);
        return;
      }
    }
    select("");
  };

  function resize() {
    const height = stage?.clientHeight ?? 0;
    const width = stage?.clientWidth ?? 0;
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
  }

  ui.mount();
  resize();
  fitVisible(overview, homePadding, false);
  updateVisibility();
  const observer = new ResizeObserver(() => {
    const before = fitAngle(camera.aspect);
    resize();
    if (autoFit && fitAngle(camera.aspect) !== before)
      fitVisible(autoFit.direction, autoFit.padding, false);
    projection.cancel();
    partsInset = measurePartsInset();
    render();
  });
  observer.observe(stage);

  function replaceParts(next: ReturnType<typeof loadParts>) {
    bounds.copy(modelBounds(next.root));
    scene.remove(root);
    disposeModel(root);
    ({ root, parts } = next);
    root.visible = comparison === null;
    scene.add(root);
    bounds.getCenter(center);
    radius = Math.max(bounds.getBoundingSphere(new Sphere()).radius, 0.1);
    rows = indexParts(next.parts);
    selection.retain(partById);
    visibility.retain(partById);
    updateVisibility();
    if (autoFit) fitVisible(autoFit.direction, autoFit.padding, true);
  }

  function removeComparison() {
    if (!comparison) return;
    const { left, right } = comparison;
    scene.remove(left, right);
    disposeModel(left);
    disposeModel(right);
    comparison = null;
  }

  function replaceComparison(wipe: CadWipe | null) {
    if (!divider) return;
    const direction = camera.position.clone().sub(controls.target);
    if (!wipe) {
      if (!comparison) return;
      removeComparison();
      root.visible = true;
      divider.hide();
      ui.setComparing(false);
      fitVisible(direction, homePadding, false);
      return;
    }
    const left = loadParts(wipe.left.parts).root;
    let right: Object3D | undefined;
    try {
      right = loadParts(wipe.right.parts).root;
      const bounds = modelBounds(left).union(modelBounds(right));
      removeComparison();
      comparison = {
        left,
        right,
        bounds,
        center: bounds.getCenter(new Vector3()),
        radius: Math.max(bounds.getBoundingSphere(new Sphere()).radius, 0.1),
      };
    } catch (error) {
      disposeModel(left);
      if (right) disposeModel(right);
      throw error;
    }
    scene.add(left, right);
    root.visible = false;
    ui.setComparing(true);
    projection.cancel();
    partsInset = 0;
    divider.show(wipe.left.version, wipe.right.version);
    fitVisible(direction, homePadding, false);
  }

  window.addEventListener(
    "pagehide",
    () => {
      observer.disconnect();
      motion.cancel();
      projection.cancel();
      controls.dispose();
      ui.dispose();
      divider?.dispose();
      removeComparison();
      disposeModel(root);
      disposeModel(grid.mesh);
      disposeModel(outline);
      renderer.dispose();
    },
    { once: true },
  );
  return {
    applyGraphics,
    replaceParts,
    replaceComparison,
    setParameters: ui.setParameters,
    setMenusBlocked: ui.setMenusBlocked,
    focusParts: ui.focusParts,
  };
}
