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

type CutPoint = { coords: Vector2; neighbors: Set<CutPoint> };

function capLoops(points: Iterable<CutPoint>) {
  const visited = new Set<CutPoint>();
  const loops: { points: Vector2[]; area: number }[] = [];
  for (const start of points) {
    if (visited.has(start) || !start.neighbors.size) continue;
    if (start.neighbors.size !== 2) return [];
    const loop = [start.coords];
    visited.add(start);
    let previous = start;
    let current = start.neighbors.values().next().value;
    while (current && current !== start) {
      if (current.neighbors.size !== 2 || visited.has(current)) return [];
      visited.add(current);
      loop.push(current.coords);
      const successor: CutPoint | undefined = [...current.neighbors].find(
        (point) => point !== previous,
      );
      previous = current;
      current = successor;
    }
    if (!current) return [];
    const area = Math.abs(ShapeUtils.area(loop));
    if (area > 0) loops.push({ points: loop, area });
    if (loops.length > 256) return [];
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
  const to3 = new Vector3().setComponent(axis, position);

  function append(out: number[], point: Vector2) {
    to3.setComponent(u, point.x).setComponent(v, point.y);
    out.push(to3.x, to3.y, to3.z);
  }

  function vertex(x: number, y: number) {
    const key = `${x},${y}`;
    let point = points.get(key);
    if (!point) {
      point = { coords: new Vector2(x, y), neighbors: new Set() };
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
    if (!first || !second || first.neighbors.has(second)) continue;
    first.neighbors.add(second);
    second.neighbors.add(first);
    append(lines, first.coords);
    append(lines, second.coords);
  }
  if (!lines.length || !canCap()) return { lines, faces };

  const rings = capLoops(points.values());
  const regions: { outer: Vector2[]; holes: Vector2[][]; depth: number }[] = [];
  for (const { points: loop } of rings) {
    const point = loop[0];
    if (!point) continue;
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
