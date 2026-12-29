import { Vector3 } from "three";

export function cadStl(parts: readonly { positions: Float32Array }[]) {
  const count = parts.reduce((sum, part) => sum + part.positions.length / 9, 0);
  const stl = new DataView(new ArrayBuffer(84 + count * 50));
  stl.setUint32(80, count, true);
  const a = new Vector3();
  const b = new Vector3();
  const c = new Vector3();
  const normal = new Vector3();
  let offset = 84;
  for (const { positions } of parts) {
    for (let i = 0; i < positions.length; i += 9) {
      a.fromArray(positions, i);
      b.fromArray(positions, i + 3);
      c.fromArray(positions, i + 6);
      normal.subVectors(b, a).cross(c.sub(a)).normalize();
      stl.setFloat32(offset, normal.x, true);
      stl.setFloat32(offset + 4, normal.y, true);
      stl.setFloat32(offset + 8, normal.z, true);
      for (let axis = 0; axis < 9; axis++) {
        stl.setFloat32(offset + 12 + axis * 4, positions[i + axis], true);
      }
      offset += 50;
    }
  }
  return stl;
}
