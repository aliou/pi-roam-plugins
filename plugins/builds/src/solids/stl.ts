import { type BufferGeometry, Vector3 } from "three";

export function solidStl(geometry: BufferGeometry) {
  const index = geometry.getIndex();
  const points = geometry.getAttribute("position");
  if (!index?.count || index.count % 3)
    throw new Error("Invalid plate triangles");
  const count = index.count / 3;
  const stl = new Uint8Array(84 + count * 50);
  const data = new DataView(stl.buffer);
  data.setUint32(80, count, true);

  const vertices = new Set<string>();
  const links = Array.from({ length: points.count }, (_, i) => {
    const key = `${points.getX(i)},${points.getY(i)},${points.getZ(i)}`;
    if (vertices.has(key))
      throw new Error("Plate mesh has coincident vertices");
    vertices.add(key);
    return new Map<number, number>();
  });
  const a = new Vector3();
  const b = new Vector3();
  const c = new Vector3();
  const normal = new Vector3();
  const side = new Vector3();
  let volume6 = 0;

  for (let i = 0; i < count; i++) {
    const u = index.getX(3 * i);
    const v = index.getX(3 * i + 1);
    const w = index.getX(3 * i + 2);
    for (const [center, from, to] of [
      [u, v, w],
      [v, w, u],
      [w, u, v],
    ]) {
      if (links[center].has(from))
        throw new Error("Plate mesh repeats an oriented edge");
      links[center].set(from, to);
    }
    a.fromBufferAttribute(points, u);
    b.fromBufferAttribute(points, v);
    c.fromBufferAttribute(points, w);
    normal.subVectors(b, a).cross(side.subVectors(c, a));
    const length = normal.length();
    if (!Number.isFinite(length) || length === 0)
      throw new Error("Degenerate plate triangle");
    volume6 += a.dot(normal);
    normal.divideScalar(length);

    let offset = 84 + 50 * i;
    for (const { x, y, z } of [normal, a, b, c]) {
      data.setFloat32(offset, x, true);
      data.setFloat32(offset + 4, -z, true);
      data.setFloat32(offset + 8, y, true);
      offset += 12;
    }
  }
  for (const link of links) {
    const [start] = link.keys();
    let next = start;
    let visited = 0;
    do {
      const to = link.get(next);
      if (to === undefined || visited === link.size)
        throw new Error("Plate mesh has an open vertex fan");
      next = to;
      visited++;
    } while (next !== start);
    if (visited !== link.size)
      throw new Error("Plate mesh has a split vertex fan");
  }
  if (!Number.isFinite(volume6) || volume6 <= 0)
    throw new Error("Plate mesh has no positive volume");
  return { stl, volume: volume6 / 6 };
}
