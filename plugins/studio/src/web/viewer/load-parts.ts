import {
  BufferAttribute,
  BufferGeometry,
  Group,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
} from "three";
import { validateParts } from "../../cad-output.ts";

const zUpToYUp = new Matrix4().set(
  1,
  0,
  0,
  0,
  0,
  0,
  1,
  0,
  0,
  -1,
  0,
  0,
  0,
  0,
  0,
  1,
);

export function loadParts(input: unknown) {
  const root = new Group();
  const parts = validateParts(input).map(({ id, name, color, positions }) => {
    const geometry = new BufferGeometry();
    geometry.setAttribute(
      "position",
      new BufferAttribute(positions.slice(), 3),
    );
    geometry.applyMatrix4(zUpToYUp);
    geometry.computeVertexNormals();
    const object = new Mesh(geometry, new MeshStandardMaterial({ color }));
    root.add(object);
    return { id, label: name, object };
  });
  return { root, parts, views: [], layers: [] };
}
