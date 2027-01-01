const svg = "http://www.w3.org/2000/svg";
type Point = { x: number; y: number };
type Box = Point & { w: number; h: number };
type Item = Box & {
  rotation: number;
  style: { color: string; stroke: string; fill: string };
  body: { kind: string; [key: string]: unknown };
};

function node<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number>,
) {
  const result = document.createElementNS(svg, tag);
  for (const [k, v] of Object.entries(attrs)) result.setAttribute(k, String(v));
  return result;
}

const palette: Record<string, string> = {
  ink: "var(--roam-text, #e8e4d6)",
  gray: "var(--roam-secondary, #a4a295)",
  red: "var(--roam-negative, #ff897d)",
  orange: "#edab66",
  yellow: "var(--roam-warning, #ebcc78)",
  green: "var(--roam-positive, #a1cc92)",
  blue: "var(--roam-information, #91c2d9)",
  violet: "#bb9de2",
};

function draw(item: Item) {
  const { x, y, w, h, rotation, style, body } = item;
  const group = node("g", {
    transform: `translate(${x} ${y}) rotate(${(rotation * 180) / Math.PI} ${w / 2} ${h / 2})`,
  });
  const color = palette[style.color] ?? palette.ink ?? "currentColor";
  const stroke =
    style.stroke === "thick" ? 5 : style.stroke === "medium" ? 3 : 1.5;
  const path = (points: string) =>
    node("polyline", {
      points,
      fill: "none",
      stroke: color,
      "stroke-width": stroke,
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
    });
  const shape = {
    stroke: color,
    "stroke-width": stroke,
    fill: style.fill === "none" ? "none" : color,
    "fill-opacity": style.fill === "tint" ? 0.18 : 1,
  };
  if (body.kind === "rect")
    group.append(node("rect", { width: w, height: h, ...shape }));
  else if (body.kind === "ellipse")
    group.append(
      node("ellipse", { cx: w / 2, cy: h / 2, rx: w / 2, ry: h / 2, ...shape }),
    );
  else if (body.kind === "pencil" && Array.isArray(body.points)) {
    const points = body.points.flatMap((v, i, all) =>
      i % 2 === 0 ? [`${Number(v) * w},${Number(all[i + 1]) * h}`] : [],
    );
    group.append(path(points.join(" ")));
  } else if (body.kind === "line") {
    const a = { x: Number(body.x1) * w, y: Number(body.y1) * h };
    const b = { x: Number(body.x2) * w, y: Number(body.y2) * h };
    group.append(path(`${a.x},${a.y} ${b.x},${b.y}`));
    const arrow = (from: Point, to: Point) => {
      const direction = Math.atan2(to.y - from.y, to.x - from.x);
      const wing = (angle: number) =>
        `${to.x - 12 * Math.cos(angle)},${to.y - 12 * Math.sin(angle)}`;
      return path(
        `${wing(direction - 0.55)} ${to.x},${to.y} ${wing(direction + 0.55)}`,
      );
    };
    if (body.arrow === "end" || body.arrow === "both")
      group.append(arrow(a, b));
    if (body.arrow === "both") group.append(arrow(b, a));
  } else {
    const text = body.kind === "text";
    const width = text ? Math.max(w, 1) : Math.max(w, 100);
    const height = text ? Math.max(h, Number(body.size) * 2) : Math.max(h, 35);
    if (!text)
      group.append(
        node("rect", {
          width,
          height,
          ...shape,
          fill: "none",
          "stroke-dasharray": "4 4",
        }),
      );
    const wrapper = node("foreignObject", { width, height });
    const words = document.createElement("div");
    words.style.cssText = `color:${color};font-size:${text ? Number(body.size) : 14}px;line-height:1.2;white-space:pre-wrap;overflow-wrap:anywhere;`;
    words.textContent = text
      ? String(body.text)
      : `Unsupported item: ${body.kind}`;
    wrapper.append(words);
    group.append(wrapper);
  }
  return group;
}

export function boardCanvas(emit: (kind: string, value: string) => void) {
  const viewport = node("svg", { role: "img", "aria-label": "Board canvas" });
  viewport.style.cssText =
    "position:fixed;inset:0;width:100%;height:100%;touch-action:none;user-select:none;background:var(--roam-canvas,#161616)";
  const scene = node("g", {});
  const ink = node("polyline", {
    fill: "none",
    "stroke-width": 2,
    stroke: "currentColor",
  });
  viewport.append(scene, ink);
  document.body.append(viewport);
  let scale = 1;
  let anchor = { x: 0, y: 0 };
  let mode = "hand";
  let stroke: Point[] = [];
  let initialized = false;
  const pointers = new Map<number, Point>();
  const point = (e: MouseEvent) => ({ x: e.clientX, y: e.clientY });
  const world = (p: Point) => ({
    x: (p.x - anchor.x) / scale,
    y: (p.y - anchor.y) / scale,
  });
  const transform = () =>
    scene.setAttribute(
      "transform",
      `translate(${anchor.x} ${anchor.y}) scale(${scale})`,
    );
  function zoom(at: Point, multiple: number) {
    const before = world(at);
    scale = Math.max(0.08, Math.min(8, scale * multiple));
    anchor = { x: at.x - before.x * scale, y: at.y - before.y * scale };
    transform();
  }
  const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
  const centre = (a: Point, b: Point) => ({
    x: (a.x + b.x) / 2,
    y: (a.y + b.y) / 2,
  });
  viewport.addEventListener("pointerdown", (event) => {
    viewport.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, point(event));
    if (mode === "pen" && pointers.size === 1) stroke = [point(event)];
    else {
      stroke = [];
      ink.removeAttribute("points");
    }
  });
  viewport.addEventListener("pointermove", (event) => {
    const previous = pointers.get(event.pointerId);
    if (!previous) return;
    const next = point(event);
    pointers.set(event.pointerId, next);
    const other = [...pointers].find(([id]) => id !== event.pointerId)?.[1];
    if (other) {
      const at = centre(next, other);
      const before = centre(previous, other);
      anchor.x += at.x - before.x;
      anchor.y += at.y - before.y;
      zoom(at, distance(next, other) / Math.max(distance(previous, other), 1));
    } else if (mode === "hand") {
      anchor.x += next.x - previous.x;
      anchor.y += next.y - previous.y;
      transform();
    } else if (mode === "pen" && stroke.length > 0 && stroke.length < 2000) {
      stroke.push(next);
      ink.setAttribute(
        "points",
        stroke.map(({ x, y }) => `${x},${y}`).join(" "),
      );
    }
  });
  function finish(event: PointerEvent) {
    const start = pointers.get(event.pointerId);
    pointers.delete(event.pointerId);
    const at = point(event);
    if (event.type === "pointerup" && !pointers.size && start) {
      if (mode === "text" && distance(start, at) < 14)
        emit("board-text", JSON.stringify(world(at)));
      if (mode === "pen" && stroke.length > 1) {
        const points = stroke.map(world);
        const bounds = bounding(points.map((p) => ({ ...p, w: 0, h: 0 })));
        emit(
          "board-ink",
          JSON.stringify({
            ...bounds,
            body: {
              kind: "pencil",
              points: points.flatMap((p) => [
                (p.x - bounds.x) / bounds.w,
                (p.y - bounds.y) / bounds.h,
              ]),
            },
          }),
        );
      }
    }
    stroke = [];
    ink.removeAttribute("points");
  }
  viewport.addEventListener("pointerup", finish);
  viewport.addEventListener("pointercancel", finish);
  viewport.addEventListener(
    "wheel",
    (event) => {
      event.preventDefault();
      zoom(point(event), Math.exp(-event.deltaY * 0.002));
    },
    { passive: false },
  );
  return {
    show(items: Item[]) {
      scene.replaceChildren(...items.map(draw));
      if (!initialized && items.length) {
        const bounds = bounding(items);
        scale = Math.min(
          1,
          (window.innerWidth - 48) / bounds.w,
          (window.innerHeight - 48) / bounds.h,
        );
        scale = Math.max(0.08, scale);
        anchor = {
          x: (window.innerWidth - bounds.w * scale) / 2 - bounds.x * scale,
          y:
            Math.min(90, (window.innerHeight - bounds.h * scale) / 2) -
            bounds.y * scale,
        };
        initialized = true;
        transform();
      }
    },
    mode(next: string) {
      mode = next;
    },
    region(): Box {
      return {
        ...world({ x: 0, y: 0 }),
        w: window.innerWidth / scale,
        h: window.innerHeight / scale,
      };
    },
  };
}

function bounding(items: Box[]): Box {
  const x = Math.min(...items.map((item) => item.x));
  const y = Math.min(...items.map((item) => item.y));
  const w = Math.max(1, Math.max(...items.map((item) => item.x + item.w)) - x);
  const h = Math.max(1, Math.max(...items.map((item) => item.y + item.h)) - y);
  return { x, y, w, h };
}
