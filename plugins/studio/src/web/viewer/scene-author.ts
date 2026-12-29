import * as THREE from "three";
import { sceneLabelLimit, validSceneLabel } from "./scene-label.ts";

type Point = readonly [number, number, number];

export const sceneLimits = {
  objects: 2000,
  depth: 64,
  elements: 1_000_000,
  attributes: 16,
  materials: 256,
  groups: 256,
  views: 32,
  layers: 64,
  label: sceneLabelLimit,
  magnitude: 1_000_000_000,
};

export const objectTypes = new Set([
  "Group",
  "Object3D",
  "Mesh",
  "Line",
  "LineLoop",
  "LineSegments",
  "Points",
]);
export const materialTypes = new Set([
  "MeshStandardMaterial",
  "MeshPhysicalMaterial",
  "MeshBasicMaterial",
  "MeshLambertMaterial",
  "MeshPhongMaterial",
  "MeshNormalMaterial",
  "LineBasicMaterial",
  "LineDashedMaterial",
  "PointsMaterial",
]);

export const attributeRanges = new Map<string, readonly [number, number]>([
  ["Float32Array", [-sceneLimits.magnitude, sceneLimits.magnitude]],
  ["Int8Array", [-128, 127]],
  ["Uint8Array", [0, 255]],
  ["Uint8ClampedArray", [0, 255]],
  ["Int16Array", [-32768, 32767]],
  ["Uint16Array", [0, 65535]],
  ["Int32Array", [-2147483648, 2147483647]],
  ["Uint32Array", [0, 4294967295]],
]);

export function validCoordinate(value: unknown): value is number {
  return typeof value === "number" && Math.abs(value) <= sceneLimits.magnitude;
}

type SceneApi = {
  part(id: string, label: string, object: THREE.Object3D): void;
  view(label: string, position: Point, target: Point): void;
  layer(label: string, ids: readonly string[]): void;
  material(color: number): THREE.MeshStandardMaterial;
};

function label(value: string) {
  if (!validSceneLabel(value)) {
    throw new Error(
      `Use nonempty IDs and labels of at most ${sceneLabelLimit} characters.`,
    );
  }
  return value.trim();
}

function point(value: Point) {
  if (
    !Array.isArray(value) ||
    value.length !== 3 ||
    ![...value].every(validCoordinate)
  ) {
    throw new Error(
      "Camera positions and targets must be bounded, finite XYZ arrays.",
    );
  }
  return [...value];
}

function prepareGeometry(root: THREE.Group) {
  const geometries = new Map<THREE.BufferGeometry, THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const seen = new Set<THREE.Object3D>();
  let elements = 0;
  let drawn = 0;

  function geometryFor(source: THREE.BufferGeometry) {
    const cached = geometries.get(source);
    if (cached) return cached;
    const attributes = Object.entries(source.attributes);
    if (
      attributes.length > sceneLimits.attributes ||
      Object.keys(source.morphAttributes).length ||
      source.groups.length > sceneLimits.groups
    ) {
      throw new Error(
        "Scene geometry has too many attributes or groups, or uses morph targets.",
      );
    }
    const position = source.attributes.position;
    if (position?.itemSize !== 3 || !position.count) {
      throw new Error("Scene geometry needs a nonempty XYZ position buffer.");
    }
    for (const attribute of [
      ...attributes.map(([, value]) => value),
      source.index,
    ]) {
      if (attribute === null) continue;
      if (
        !(attribute instanceof THREE.BufferAttribute) ||
        !attributeRanges.has(attribute.array.constructor.name)
      ) {
        throw new Error("Use ordinary numeric buffer attributes.");
      }
      elements += attribute.array.length;
      if (elements > sceneLimits.elements)
        throw new Error("Scene geometry exceeds the buffer size limit.");
      if (attribute === source.index) {
        if (
          attribute.itemSize !== 1 ||
          !["Uint8Array", "Uint16Array", "Uint32Array"].includes(
            attribute.array.constructor.name,
          ) ||
          attribute.array.some((value) => value >= position.count)
        )
          throw new Error("Scene geometry has invalid indices.");
      } else if (
        !Number.isInteger(attribute.itemSize) ||
        attribute.itemSize < 1 ||
        attribute.itemSize > 4 ||
        attribute.count !== position.count ||
        (attribute.array instanceof Float32Array &&
          !attribute.array.every(validCoordinate))
      ) {
        throw new Error(
          "Scene geometry has invalid attribute values or sizes.",
        );
      }
    }
    const geometry = new THREE.BufferGeometry().copy(source);
    geometry.userData = {};
    geometries.set(source, geometry);
    return geometry;
  }

  function visit(object: THREE.Object3D, depth: number) {
    if (
      depth > sceneLimits.depth ||
      seen.size >= sceneLimits.objects ||
      seen.has(object)
    ) {
      throw new Error(
        "Scene exceeds the object count or nesting limit, or reuses an object.",
      );
    }
    seen.add(object);
    if (!objectTypes.has(object.type) || object.animations.length)
      throw new Error("Use ordinary, static scene objects.");
    object.userData = {};
    if (
      object instanceof THREE.Mesh ||
      object instanceof THREE.Line ||
      object instanceof THREE.Points
    ) {
      object.geometry = geometryFor(object.geometry);
      drawn +=
        object.geometry.index?.count ??
        object.geometry.getAttribute("position")?.count ??
        0;
      if (drawn > sceneLimits.elements)
        throw new Error("Scene geometry exceeds the total draw size limit.");
      const entries = Array.isArray(object.material)
        ? object.material
        : [object.material];
      if (entries.length > sceneLimits.materials)
        throw new Error("Scene has too many materials.");
      for (const material of entries) {
        if (materials.has(material)) continue;
        if (
          materials.size >= sceneLimits.materials ||
          !materialTypes.has(material.type)
        ) {
          throw new Error(
            "Use a limited set of standard mesh, line, or point materials.",
          );
        }
        if (
          Object.values(material).some(
            (value) => value instanceof THREE.Texture,
          )
        ) {
          throw new Error("Scenes must not contain textures.");
        }
        material.userData = {};
        materials.add(material);
      }
    }
    for (const child of object.children) visit(child, depth + 1);
  }

  visit(root, 0);
}

export function run(build: (three: typeof THREE, api: SceneApi) => void) {
  try {
    const root = new THREE.Group();
    const parts = new Map<string, string>();
    const views: { label: string; position: number[]; target: number[] }[] = [];
    const layers: { label: string; ids: string[] }[] = [];
    const api: SceneApi = {
      part(id, title, object) {
        const key = label(id);
        if (parts.has(key)) throw new Error(`Duplicate part ID: ${key}`);
        if (parts.size >= sceneLimits.objects - 1)
          throw new Error("Scene has too many parts.");
        if (!(object instanceof THREE.Object3D) || object.parent) {
          throw new Error("Register each detached Object3D only once.");
        }
        parts.set(key, label(title));
        root.add(object);
      },
      view(title, position, target) {
        if (views.length >= sceneLimits.views)
          throw new Error("Scene has too many camera views.");
        const from = point(position);
        const to = point(target);
        if (from.every((coordinate, axis) => coordinate === to[axis])) {
          throw new Error("Camera position and target must differ.");
        }
        views.push({ label: label(title), position: from, target: to });
      },
      layer(title, ids) {
        if (
          layers.length >= sceneLimits.layers ||
          !Array.isArray(ids) ||
          ids.length >= sceneLimits.objects
        ) {
          throw new Error("Scene has too many layers or part references.");
        }
        layers.push({
          label: label(title),
          ids: [...new Set(Array.from(ids, label))],
        });
      },
      material(color) {
        return new THREE.MeshStandardMaterial({
          color,
          roughness: 0.65,
          metalness: 0.08,
        });
      },
    };

    build(THREE, Object.freeze(api));
    if (!parts.size)
      throw new Error("Register at least one part with api.part().");
    for (const layer of layers) {
      const missing = layer.ids.find((id) => !parts.has(id));
      if (missing !== undefined)
        throw new Error(`Unknown part ID in ${layer.label}: ${missing}`);
    }
    prepareGeometry(root);
    root.updateMatrixWorld(true);
    postMessage(
      JSON.stringify({
        parts: [...parts],
        views,
        layers,
        model: root.toJSON(),
      }),
    );
  } catch (error) {
    postMessage(
      JSON.stringify({
        error: error instanceof Error ? error.message : String(error),
      }),
    );
  }
}
