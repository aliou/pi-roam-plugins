import { type BufferGeometry, ShapeUtils, Vector2, Vector3 } from "three";

export function isClosedMesh(geometry: BufferGeometry) {
  const vertices = geometry.getAttribute("position");
  const edges = new Map<string, number>();
  const point = new Vector3();
  const keyAt = (i: number) =>
    point.fromBufferAttribute(vertices, i).toArray().join(",");
  for (let i = 0; i < vertices.count; i += 3) {
    const last = keyAt(i + 2);
    let start = last;
    for (const end of [keyAt(i), keyAt(i + 1), last]) {
      if (start === end) return false;
      const forward = start < end;
      const key = forward ? `${start}:${end}` : `${end}:${start}`;
      const previous = edges.get(key) ?? 0;
      const pair = previous | (forward ? 1 : 2);
      if (previous === pair) return false;
      edges.set(key, pair);
      start = end;
    }
  }
  for (const pair of edges.values()) if (pair !== 3) return false;
  return edges.size > 0;
}

function contains(loop: Vector2[], point: Vector2) {
  let inside = false;
  let a = loop.at(-1);
  if (!a) return false;
  for (const b of loop) {
    if (
      a.y > point.y !== b.y > point.y &&
      point.x < a.x + ((point.y - a.y) * (b.x - a.x)) / (b.y - a.y)
    )
      inside = !inside;
    a = b;
  }
  return inside;
}

type CutPoint = { coords: Vector2; edges: Map<CutPoint, boolean> };

function nextEdge(current: CutPoint, previous: CutPoint) {
  const x = previous.coords.x - current.coords.x;
  const y = previous.coords.y - current.coords.y;
  let next: CutPoint | undefined;
  let smallestTurn = Infinity;
  for (const [point, outgoing] of current.edges) {
    if (!outgoing) continue;
    if (current.edges.size <= 2) return point;
    const dx = point.coords.x - current.coords.x;
    const dy = point.coords.y - current.coords.y;
    const turn = Math.atan2(y * dx - x * dy, x * dx + y * dy);
    const clockwise = turn < 0 ? turn + 2 * Math.PI : turn;
    if (clockwise >= smallestTurn) continue;
    smallestTurn = clockwise;
    next = point;
  }
  return next;
}

function capLoops(points: Iterable<CutPoint>) {
  const loops: { points: Vector2[]; area: number }[] = [];
  for (const start of points) {
    let next: CutPoint | undefined;
    for (const [point, outgoing] of start.edges) {
      if (!outgoing) continue;
      next = point;
      break;
    }
    if (!next) continue;
    let current = start;
    const path = [start];
    const indices = new Map([[start, 0]]);
    while (next) {
      current.edges.set(next, false);
      const index = indices.get(next);
      if (index === undefined) {
        indices.set(next, path.length);
        path.push(next);
      } else {
        const tail = path.splice(index + 1);
        const loop = [next.coords, ...tail.map((point) => point.coords)];
        for (const point of tail) indices.delete(point);
        const area = Math.abs(ShapeUtils.area(loop));
        if (area > 0) loops.push({ points: loop, area });
        if (loops.length > 256) return [];
      }
      const previous = current;
      current = next;
      next = nextEdge(current, previous);
    }
    if (path.length !== 1) return [];
  }
  return loops.sort((a, b) => b.area - a.area);
}

export function sliceSection(
  geometry: BufferGeometry,
  axis: number,
  position: number,
  facing: number,
  canCap: () => boolean,
) {
  const lines: number[] = [];
  const faces: number[] = [];
  const points = new Map<string, CutPoint>();
  const u = (axis + 1) % 3;
  const v = (axis + 2) % 3;
  const vertices = geometry.getAttribute("position");
  const a = new Vector3();
  const b = new Vector3();
  const c = new Vector3();
  const corners = [a, b, c];
  const normal = new Vector3();
  const side = new Vector3();
  const to3 = new Vector3().setComponent(axis, position);

  function append(out: number[], point: Vector2) {
    to3.setComponent(u, point.x).setComponent(v, point.y);
    out.push(to3.x, to3.y, to3.z);
  }

  function vertex(x: number, y: number) {
    const key = `${x},${y}`;
    let point = points.get(key);
    if (!point) {
      point = { coords: new Vector2(x, y), edges: new Map() };
      points.set(key, point);
    }
    return point;
  }

  const cut = new Set<CutPoint>();
  for (let i = 0; i < vertices.count; i += 3) {
    a.fromBufferAttribute(vertices, i);
    b.fromBufferAttribute(vertices, i + 1);
    c.fromBufferAttribute(vertices, i + 2);
    if (corners.every((point) => point.getComponent(axis) === position))
      continue;
    cut.clear();
    let start = c;
    for (const end of corners) {
      const az = start.getComponent(axis);
      const bz = end.getComponent(axis);
      if (az === position)
        cut.add(vertex(start.getComponent(u), start.getComponent(v)));
      if (
        (az < position && bz > position) ||
        (bz < position && az > position)
      ) {
        const [low, high] = az < bz ? [start, end] : [end, start];
        const t = (position - Math.min(az, bz)) / Math.abs(bz - az);
        cut.add(
          vertex(
            low.getComponent(u) +
              (high.getComponent(u) - low.getComponent(u)) * t,
            low.getComponent(v) +
              (high.getComponent(v) - low.getComponent(v)) * t,
          ),
        );
      }
      start = end;
    }
    if (cut.size !== 2) continue;
    const [first, second] = cut;
    if (!first || !second) continue;
    normal.subVectors(b, a).cross(side.subVectors(c, a));
    const dot =
      (second.coords.y - first.coords.y) * normal.getComponent(u) -
      (second.coords.x - first.coords.x) * normal.getComponent(v);
    const [from, to] = dot > 0 ? [first, second] : [second, first];
    if (!from.edges.has(to)) {
      from.edges.set(to, true);
      to.edges.set(from, false);
      append(lines, first.coords);
      append(lines, second.coords);
    } else if (to.edges.get(from)) {
      to.edges.set(from, false);
    }
  }
  if (!lines.length || !canCap()) return { lines, faces };

  const rings = capLoops(points.values());
  const regions: { outer: Vector2[]; holes: Vector2[][]; depth: number }[] = [];
  for (const { points: loop } of rings) {
    const [first, second] = loop;
    if (!first || !second) continue;
    const point = new Vector2().lerpVectors(first, second, 0.5);
    const parent = regions.findLast(({ outer }) => contains(outer, point));
    const depth = parent ? parent.depth + 1 : 0;
    regions.push({ outer: loop, holes: [], depth });
    if (depth % 2) parent?.holes.push(loop);
  }
  for (const { outer, holes, depth } of regions) {
    if (depth % 2) continue;
    const triangles = ShapeUtils.triangulateShape(outer, holes);
    const ringPoints = outer.concat(...holes);
    for (const [i, j, k] of triangles) {
      if (i === undefined || j === undefined || k === undefined) continue;
      const a = ringPoints[i];
      const b = ringPoints[j];
      const c = ringPoints[k];
      if (!a || !b || !c) continue;
      const area = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
      append(faces, a);
      append(faces, area * facing > 0 ? b : c);
      append(faces, area * facing > 0 ? c : b);
    }
  }
  return { lines, faces };
}
