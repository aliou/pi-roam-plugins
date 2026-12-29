import {
  BufferAttribute,
  BufferGeometry,
  Group,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
} from "three";
import { sceneLimits, validCoordinate } from "./scene-author.ts";
import { validSceneLabel } from "./scene-label.ts";

export type CadPart = {
  id: string;
  name: string;
  color: string;
  positions: Float32Array;
};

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

function validPart(value: unknown): value is CadPart {
  if (!value || typeof value !== "object") return false;
  const { id, name, color, positions } = value as Partial<CadPart>;
  return (
    validSceneLabel(id) &&
    validSceneLabel(name) &&
    typeof color === "string" &&
    /^#(?:[\da-f]{3}|[\da-f]{6})$/i.test(color) &&
    positions instanceof Float32Array &&
    positions.length > 0 &&
    positions.length % 9 === 0
  );
}

export function loadParts(input: unknown) {
  if (
    !Array.isArray(input) ||
    !input.length ||
    input.length > sceneLimits.materials
  )
    throw new Error("Invalid CAD part count.");

  const ids = new Set<string>();
  let elements = 0;
  const validated: CadPart[] = [];
  for (const part of input) {
    if (!validPart(part) || ids.has(part.id))
      throw new Error("Invalid CAD part or duplicate ID.");
    elements += part.positions.length;
    if (
      elements > sceneLimits.elements ||
      !part.positions.every(validCoordinate)
    )
      throw new Error("Invalid or oversized CAD positions.");
    ids.add(part.id);
    validated.push(part);
  }

  const root = new Group();
  const parts = validated.map(({ id, name, color, positions }) => {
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
