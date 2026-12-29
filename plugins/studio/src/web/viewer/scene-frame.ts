import {
  Box3,
  Box3Helper,
  BufferGeometry,
  Color,
  DirectionalLight,
  GridHelper,
  HemisphereLight,
  LineBasicMaterial,
  Material,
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
import { updateCameraDepth } from "./camera-depth.ts";
import { loadParts } from "./load-parts.ts";
import { loadScene } from "./load-scene.ts";
import { createPartSelection } from "./part-selection.ts";
import { themeTokens, type ViewerTheme } from "./viewer-theme.ts";

export async function mount(
  bundle: string,
  source: string,
  input: unknown,
  theme: ViewerTheme,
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
        runtime = showScene(model, true);
        runtime.applyGraphics(theme.graphics);
        parent.postMessage({ selectedPart: null }, "*");
      }
      if (status) status.hidden = true;
    } catch (error) {
      report(error);
    }
  }
  try {
    applyCssTheme(theme);
    function receive(event: MessageEvent) {
      if (event.source !== parent) return;
      if (event.data?.theme) {
        theme = event.data.theme;
        applyCssTheme(theme);
        runtime?.applyGraphics(theme.graphics);
      }
      if (cad && event.data?.parts !== undefined) showParts(event.data.parts);
    }
    window.addEventListener("message", receive);
    window.addEventListener(
      "pagehide",
      () => window.removeEventListener("message", receive),
      { once: true },
    );
    if (cad) {
      showParts(input);
      return;
    }
    const model = await loadScene(bundle, source);
    runtime = showScene(model, false);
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
  for (const key of Object.keys(themeTokens) as (keyof typeof themeTokens)[])
    style.setProperty(`--${key}`, theme.css[key]);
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

function showScene(model: Awaited<ReturnType<typeof loadScene>>, cad: boolean) {
  const { views, layers } = model;
  let { root, parts } = model;
  function element<T extends HTMLElement>(selector: string) {
    const node = document.querySelector<T>(selector);
    if (!node) throw new Error(`Missing scene control: ${selector}`);
    return node;
  }
  const stage = element<HTMLElement>("#stage");
  const viewSelect = element<HTMLSelectElement>("#views");
  const fitButton = element<HTMLButtonElement>("#fit");
  const partSelect = element<HTMLSelectElement>("#parts");
  const layerSelect = element<HTMLSelectElement>("#layers");
  const hide = element<HTMLButtonElement>("#hide");
  const isolate = element<HTMLButtonElement>("#isolate");
  const show = element<HTMLButtonElement>("#show");
  const reset = element<HTMLButtonElement>("#reset");
  const actions = element<HTMLElement>("#actions");
  const explode = element<HTMLInputElement>("#explode");
  const dimensions = element<HTMLOutputElement>("#dimensions");

  const bounds = modelBounds(root);
  const center = bounds.getCenter(new Vector3());
  let radius = Math.max(bounds.getBoundingSphere(new Sphere()).radius, 0.1);
  const scene = new Scene();
  const background = new Color();
  scene.background = background;
  scene.add(root, new HemisphereLight(0xe4eeff, 0x7d695b, 2));
  const key = new DirectionalLight(0xffefd7, 2.4);
  key.position.set(3, 5, 4);
  const fill = new DirectionalLight(0xb7d2ff, 1.1);
  fill.position.set(-4, 2, -3);
  scene.add(key, fill);

  const divisions = 40;
  const grid = new GridHelper(divisions, divisions);
  function placeGrid() {
    const step = 10 ** Math.floor(Math.log10(radius / 2));
    grid.scale.setScalar(step);
    grid.position.set(
      Math.round(center.x / step) * step,
      bounds.min.y - radius * 0.01,
      Math.round(center.z / step) * step,
    );
  }
  placeGrid();
  scene.add(grid);
  const outline = new Box3Helper(new Box3());
  outline.visible = false;
  scene.add(outline);

  const renderer = new WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  const canvas = renderer.domElement;
  canvas.setAttribute(
    "aria-label",
    "3D view. Drag or Shift plus arrows to orbit. Scroll or press plus and minus to zoom. F fits visible parts. Escape clears selection.",
  );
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
  controls.minDistance = radius / 100;
  controls.maxDistance = radius * 100;
  controls.listenToKeyEvents(canvas);
  const render = () => renderer.render(scene, camera);
  let autoFit = false;
  let aiming = false;
  controls.addEventListener("change", () => {
    if (aiming) return;
    autoFit = false;
    viewSelect.value = "";
    updateClipping();
    render();
  });

  function applyGraphics({
    canvas,
    grid: gridColor,
    axis,
    accent,
  }: ViewerTheme["graphics"]) {
    background.setHex(canvas, SRGBColorSpace);
    if (outline.material instanceof LineBasicMaterial)
      outline.material.color.setHex(accent, SRGBColorSpace);
    const colors = grid.geometry.getAttribute("color");
    const line = new Color(gridColor);
    const middle = new Color(axis);
    for (let index = 0; index < colors.count; index++) {
      const color = Math.floor(index / 4) === divisions / 2 ? middle : line;
      colors.setXYZ(index, color.r, color.g, color.b);
    }
    colors.needsUpdate = true;
    render();
  }

  function updateClipping() {
    updateCameraDepth(camera, controls.target, center, radius);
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
    updateClipping();
    render();
  }

  const overviewDirection = new Vector3(1, 0.7, 1.2);
  function fitAngle(aspect: number) {
    const vertical = (camera.fov * Math.PI) / 360;
    return Math.min(vertical, Math.atan(Math.tan(vertical) * aspect));
  }
  function fit(direction: Vector3, box: Box3) {
    const sphere = (box.isEmpty() ? bounds : box).getBoundingSphere(
      new Sphere(),
    );
    const distance =
      (Math.max(sphere.radius, 1e-6) * 1.12) /
      Math.sin(fitAngle(camera.aspect));
    controls.maxDistance = Math.max(radius * 100, distance * 2);
    controls.minDistance = distance / 100;
    aim(
      direction.clone().normalize().multiplyScalar(distance).add(sphere.center),
      sphere.center,
    );
    autoFit = true;
  }

  function fitVisible(direction: Vector3) {
    const box = new Box3();
    for (const { object } of parts) {
      if (object.visible) box.expandByObject(object);
    }
    fit(direction, box);
  }

  const selection = createPartSelection((selectedPart) =>
    parent.postMessage({ selectedPart }, "*"),
  );
  let isolated = "";
  const hidden = new Set<string>();
  const byObject = new Map<Object3D, string>();
  const partById = new Map<string, (typeof parts)[number]>();
  const cadLayout = new Map<
    string,
    { object: Object3D; box: Box3; direction: Vector3 }
  >();
  function indexParts() {
    byObject.clear();
    partById.clear();
    cadLayout.clear();
    partSelect.replaceChildren(new Option("Select part…", ""));
    for (const [index, part] of parts.entries()) {
      const { id, label, object } = part;
      byObject.set(object, id);
      partById.set(id, part);
      partSelect.add(new Option(label, id));
      if (cad) {
        const box = new Box3().setFromObject(object);
        const direction = box.getCenter(new Vector3()).sub(center);
        if (direction.length() < radius * 0.01) {
          const angle = (index * 2 * Math.PI) / parts.length;
          direction.set(Math.cos(angle), 0, Math.sin(angle));
        }
        cadLayout.set(id, { object, box, direction: direction.normalize() });
      }
    }
    element("#explode-control").hidden = !cad || parts.length < 2;
  }
  indexParts();
  const format = new Intl.NumberFormat(undefined, { maximumFractionDigits: 3 });
  dimensions.hidden = !cad;
  layerSelect.add(new Option("All layers", ""));
  for (const [index, layer] of layers.entries())
    layerSelect.add(new Option(layer.label, String(index)));
  layerSelect.hidden = layers.length === 0;

  function updateVisibility() {
    const layer =
      layerSelect.value === "" ? undefined : layers[Number(layerSelect.value)];
    for (const { id, object } of parts) {
      object.visible = isolated
        ? isolated === id
        : !hidden.has(id) && (!layer || layer.ids.includes(id));
    }
    const selected = selection.id;
    const active = partById.get(selected);
    outline.visible = active?.object.visible ?? false;
    if (active && outline.visible) {
      outline.box.setFromObject(active.object);
      outline.visible = !outline.box.isEmpty();
    }
    partSelect.value = selected;
    if (cad) {
      const size = (cadLayout.get(selected)?.box ?? bounds).getSize(
        new Vector3(),
      );
      const xyz = [size.x, size.z, size.y].map((value) => format.format(value));
      dimensions.value = `${active ? "Part" : "Assembly"} X × Y × Z: ${xyz.join(" × ")} mm`;
    }
    hide.disabled = !active;
    hide.textContent = hidden.has(selected) ? "Unhide" : "Hide";
    isolate.disabled = !active;
    isolate.setAttribute(
      "aria-pressed",
      String(Boolean(isolated && isolated === selected)),
    );
    show.disabled = !hidden.size && !isolated && !layer;
    render();
  }

  function select(id: string) {
    selection.select(id);
    updateVisibility();
  }

  function showAll() {
    hidden.clear();
    isolated = "";
    layerSelect.value = "";
    updateVisibility();
  }

  partSelect.onchange = () => select(partSelect.value);
  layerSelect.onchange = () => {
    isolated = "";
    updateVisibility();
  };
  hide.onclick = () => {
    isolated = "";
    const selected = selection.id;
    if (!hidden.delete(selected)) hidden.add(selected);
    updateVisibility();
  };
  isolate.onclick = () => {
    isolated = isolated === selection.id ? "" : selection.id;
    updateVisibility();
  };
  show.onclick = showAll;
  function updateExplode() {
    const spacing = (explode.valueAsNumber / 100) * radius;
    for (const { object, direction } of cadLayout.values())
      object.position.copy(direction).multiplyScalar(spacing);
    updateVisibility();
  }
  explode.oninput = updateExplode;
  function resetView() {
    select("");
    showAll();
    explode.value = "0";
    if (cad) updateExplode();
    viewSelect.value = "";
    fit(overviewDirection, bounds);
  }
  reset.onclick = resetView;
  function fitCurrent() {
    viewSelect.value = "";
    fitVisible(camera.position.clone().sub(controls.target));
  }
  fitButton.onclick = fitCurrent;
  const cameras = new Map<string, () => void>();
  function addView(label: string, activate: () => void) {
    const id = String(cameras.size);
    cameras.set(id, activate);
    viewSelect.add(new Option(label, id));
  }
  viewSelect.add(new Option("Camera view…", ""));
  addView("Overview", () => fitVisible(overviewDirection));
  if (cad) {
    addView("Top", () => fitVisible(new Vector3(0, 1, 0.000001)));
    addView("Front", () => fitVisible(new Vector3(0, 0, 1)));
    addView("Right", () => fitVisible(new Vector3(1, 0, 0)));
  }
  for (const { label, position, target } of views) {
    addView(label, () => {
      autoFit = false;
      aim(new Vector3(...position), new Vector3(...target));
    });
  }
  viewSelect.onchange = () => {
    cameras.get(viewSelect.value)?.();
  };
  canvas.setAttribute("aria-keyshortcuts", "F Escape + -");
  canvas.addEventListener("keydown", (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    switch (event.key.toLowerCase()) {
      case "f":
        fitCurrent();
        break;
      case "escape":
        select("");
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
      parts.map(({ object }) => object).filter((object) => object.visible),
    );
    let picked = "";
    for (const hit of hits) {
      let id: string | undefined;
      for (
        let node: typeof hit.object | null = hit.object;
        node?.visible;
        node = node.parent
      ) {
        id = byObject.get(node);
        if (id !== undefined) break;
      }
      if (id === undefined) continue;
      picked = id;
      break;
    }
    select(picked);
  };

  function resize() {
    const width = stage.clientWidth;
    const height = stage.clientHeight;
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }
  actions.hidden = false;
  element("#camera").hidden = false;
  resize();
  fit(overviewDirection, bounds);
  updateVisibility();
  const observer = new ResizeObserver(() => {
    const before = fitAngle(camera.aspect);
    resize();
    const after = fitAngle(camera.aspect);
    if (autoFit && after !== before) {
      const offset = camera.position.clone().sub(controls.target);
      offset.multiplyScalar(Math.sin(before) / Math.sin(after));
      aim(offset.add(controls.target), controls.target);
    } else {
      render();
    }
  });
  observer.observe(stage);
  function replaceParts(next: ReturnType<typeof loadParts>) {
    bounds.copy(modelBounds(next.root));
    scene.remove(root);
    disposeModel(root);
    ({ root, parts } = next);
    scene.add(root);
    bounds.getCenter(center);
    radius = Math.max(bounds.getBoundingSphere(new Sphere()).radius, 0.1);
    placeGrid();
    indexParts();
    selection.retain(partById);
    if (!partById.has(isolated)) isolated = "";
    for (const id of hidden) if (!partById.has(id)) hidden.delete(id);
    if (!autoFit) updateClipping();
    updateExplode();
    if (autoFit) fitVisible(camera.position.clone().sub(controls.target));
  }
  window.addEventListener(
    "pagehide",
    () => {
      observer.disconnect();
      controls.dispose();
      disposeModel(root);
      grid.dispose();
      disposeModel(outline);
      renderer.dispose();
    },
    { once: true },
  );
  return { applyGraphics, replaceParts };
}
