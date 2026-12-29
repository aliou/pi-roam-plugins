import {
  Box3,
  Box3Helper,
  Color,
  DirectionalLight,
  GridHelper,
  HemisphereLight,
  PerspectiveCamera,
  Raycaster,
  Scene,
  Sphere,
  Vector2,
  Vector3,
  WebGLRenderer,
} from "three";
import { OrbitControls } from "three/addons";
import { loadScene } from "./load-scene.ts";

export async function mount(bundle: string, source: string) {
  const status = document.getElementById("status");
  try {
    const scene = await loadScene(bundle, source);
    showScene(scene);
    if (status) status.hidden = true;
  } catch (error) {
    if (status)
      status.textContent =
        error instanceof Error ? error.message : "Unable to display scene.";
  }
}

function showScene({
  root,
  parts,
  views,
  layers,
}: Awaited<ReturnType<typeof loadScene>>) {
  function element<T extends HTMLElement>(selector: string) {
    const node = document.querySelector<T>(selector);
    if (!node) throw new Error(`Missing scene control: ${selector}`);
    return node;
  }
  const stage = element<HTMLElement>("#stage");
  const chips = element<HTMLElement>("#views");
  const partSelect = element<HTMLSelectElement>("#parts");
  const layerSelect = element<HTMLSelectElement>("#layers");
  const hide = element<HTMLButtonElement>("#hide");
  const isolate = element<HTMLButtonElement>("#isolate");
  const show = element<HTMLButtonElement>("#show");
  const reset = element<HTMLButtonElement>("#reset");
  const actions = element<HTMLElement>("#actions");

  root.updateMatrixWorld(true);
  const bounds = new Box3().setFromObject(root);
  if (
    bounds.isEmpty() ||
    ![...bounds.min.toArray(), ...bounds.max.toArray()].every(Number.isFinite)
  ) {
    throw new Error("The scene has no finite geometry to frame.");
  }
  const center = bounds.getCenter(new Vector3());
  const radius = Math.max(bounds.getBoundingSphere(new Sphere()).radius, 0.1);
  const scene = new Scene();
  scene.background = new Color(0x151a22);
  scene.add(root, new HemisphereLight(0xe4eeff, 0x7d695b, 2));
  const key = new DirectionalLight(0xffefd7, 2.4);
  key.position.set(3, 5, 4);
  const fill = new DirectionalLight(0xb7d2ff, 1.1);
  fill.position.set(-4, 2, -3);
  scene.add(key, fill);

  const step = 10 ** Math.floor(Math.log10(radius / 4));
  const grid = new GridHelper(step * 40, 40, 0x65768b, 0x323d4d);
  grid.position.set(
    Math.round(center.x / step) * step,
    -radius * 0.0001,
    Math.round(center.z / step) * step,
  );
  scene.add(grid);
  const outline = new Box3Helper(new Box3(), 0x9cc8ff);
  outline.visible = false;
  scene.add(outline);

  const renderer = new WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  const canvas = renderer.domElement;
  canvas.setAttribute(
    "aria-label",
    "3D scene. Drag to orbit, scroll to zoom, or use the controls to select parts.",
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
  controls.addEventListener("change", render);

  function aim(position: Vector3, target: Vector3) {
    camera.position.copy(position);
    controls.target.copy(target);
    const distance = position.distanceTo(target);
    controls.maxDistance = Math.max(controls.maxDistance, distance * 2);
    controls.minDistance = Math.min(controls.minDistance, distance);
    camera.far = Math.max(
      radius * 200,
      distance + target.distanceTo(center) + radius * 4,
    );
    camera.updateProjectionMatrix();
    controls.update();
    render();
  }

  function overview() {
    const vertical = (camera.fov * Math.PI) / 360;
    const horizontal = Math.atan(Math.tan(vertical) * camera.aspect);
    const distance = (radius * 1.12) / Math.sin(Math.min(vertical, horizontal));
    controls.maxDistance = Math.max(radius * 100, distance * 2);
    aim(
      new Vector3(1, 0.7, 1.2).normalize().multiplyScalar(distance).add(center),
      center,
    );
  }

  let selected = "";
  let isolated = "";
  const hidden = new Set<string>();
  const byObject = new Map(parts.map(({ id, object }) => [object, id]));
  partSelect.add(new Option("Select part…", ""));
  layerSelect.add(new Option("All layers", ""));
  for (const { id, label } of parts) partSelect.add(new Option(label, id));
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
    const active = parts.find(({ id }) => id === selected);
    outline.visible = active?.object.visible ?? false;
    if (active && outline.visible) {
      outline.box.setFromObject(active.object);
      outline.visible = !outline.box.isEmpty();
    }
    partSelect.value = selected;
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

  function showAll() {
    hidden.clear();
    isolated = "";
    layerSelect.value = "";
    updateVisibility();
  }

  partSelect.onchange = () => {
    selected = partSelect.value;
    updateVisibility();
  };
  layerSelect.onchange = () => {
    isolated = "";
    updateVisibility();
  };
  hide.onclick = () => {
    isolated = "";
    if (!hidden.delete(selected)) hidden.add(selected);
    updateVisibility();
  };
  isolate.onclick = () => {
    isolated = isolated === selected ? "" : selected;
    updateVisibility();
  };
  show.onclick = showAll;
  reset.onclick = () => {
    selected = "";
    showAll();
    overview();
  };

  function chip(label: string, activate: () => void) {
    const button = document.createElement("button");
    button.textContent = label;
    button.onclick = activate;
    chips.append(button);
  }
  chip("Overview", overview);
  for (const { label, position, target } of views) {
    chip(label, () => aim(new Vector3(...position), new Vector3(...target)));
  }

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
    selected = "";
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
      selected = id;
      break;
    }
    updateVisibility();
  };

  function resize() {
    const width = Math.max(1, stage.clientWidth);
    const height = Math.max(1, stage.clientHeight);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }
  actions.hidden = false;
  reset.disabled = false;
  resize();
  overview();
  updateVisibility();
  const observer = new ResizeObserver(() => {
    resize();
    render();
  });
  observer.observe(stage);
  window.addEventListener(
    "pagehide",
    () => {
      observer.disconnect();
      controls.dispose();
      renderer.dispose();
    },
    { once: true },
  );
}
