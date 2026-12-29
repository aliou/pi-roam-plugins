import { ObjectLoader } from "three";
import { sceneLimits, validCoordinate } from "../../scene-limits.ts";
import { attributeRanges, materialTypes, objectTypes } from "./scene-author.ts";
import { validSceneLabel } from "./scene-label.ts";

type Point = [number, number, number];

type GeometryData = {
  uuid: string;
  type: "BufferGeometry";
  data: {
    attributes: Record<string, AttributeData>;
    index?: Pick<AttributeData, "type" | "array">;
    groups?: { start: number; count: number; materialIndex: number }[];
  };
};

type AttributeData = {
  type: string;
  array: number[];
  itemSize: number;
  normalized: boolean;
};
type ObjectData = {
  uuid: string;
  type: string;
  children: ObjectData[];
  matrix: number[];
  matrixAutoUpdate: boolean;
  visible: boolean;
  geometry?: string;
  material?: string | string[];
};
type ModelData = {
  object: ObjectData;
  geometries: GeometryData[];
  materials: Record<string, unknown>[];
};

function invalid(section: string): never {
  throw new Error(`Invalid or oversized scene ${section}.`);
}

function record(value: unknown): Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value))
    invalid("record");
  return value as Record<string, unknown>;
}

function list(value: unknown, limit: number, section: string): unknown[] {
  if (!Array.isArray(value) || value.length > limit) invalid(section);
  return value;
}

function name(value: unknown) {
  if (!validSceneLabel(value)) invalid("label or ID");
  return value;
}

function uuid(value: unknown) {
  if (
    typeof value !== "string" ||
    !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(value)
  )
    invalid("object ID");
  return value;
}

function numberArray(value: unknown, max: number, section: string): number[] {
  const entries = list(value, max, section);
  if (!entries.every(validCoordinate)) invalid(section);
  return entries;
}

function point(value: unknown): Point {
  const [x, y, z] = numberArray(value, 3, "camera coordinates");
  if (x === undefined || y === undefined || z === undefined)
    invalid("camera coordinates");
  return [x, y, z];
}

function integer(value: unknown, max: number, section: string) {
  if (
    typeof value !== "number" ||
    !Number.isInteger(value) ||
    value < 0 ||
    value > max
  )
    invalid(section);
  return value;
}

function readModel(value: unknown): ModelData {
  const wire = record(value);
  for (const key of [
    "images",
    "textures",
    "animations",
    "skeletons",
    "shapes",
  ]) {
    if (wire[key] !== undefined) list(wire[key], 0, key);
  }
  let elements = 0;
  function buffer(value: unknown, index = false) {
    const { type, array: raw } = record(value);
    if (typeof type !== "string") invalid("buffer type");
    const range = attributeRanges.get(type);
    if (
      !range ||
      (index && !["Uint8Array", "Uint16Array", "Uint32Array"].includes(type))
    )
      invalid("buffer type");
    const array = list(raw, sceneLimits.elements - elements, "buffer size");
    elements += array.length;
    const [min, max] = range;
    if (
      !array.every(
        (entry): entry is number =>
          typeof entry === "number" &&
          entry >= min &&
          entry <= max &&
          (type === "Float32Array" || Number.isInteger(entry)),
      )
    ) {
      invalid("buffer values");
    }
    return { type, array };
  }

  const geometryById = new Map<string, { size: number; maxMaterial: number }>();
  const geometries = list(
    wire.geometries ?? [],
    sceneLimits.objects,
    "geometries",
  ).map((entry): GeometryData => {
    const raw = record(entry);
    const id = uuid(raw.uuid);
    if (raw.type !== "BufferGeometry" || geometryById.has(id))
      invalid("geometry type or ID");
    const data = record(raw.data);
    if (
      data.morphAttributes !== undefined ||
      data.interleavedBuffers !== undefined
    )
      invalid("geometry attributes");
    const attributes: Record<string, AttributeData> = {};
    const fields = Object.entries(record(data.attributes));
    if (fields.length > sceneLimits.attributes) invalid("attribute count");
    for (const [key, entry] of fields) {
      if (!/^[a-z][a-z\d_]{0,31}$/i.test(key) || key in Object.prototype)
        invalid("attribute name");
      const field = record(entry);
      const itemSize = integer(field.itemSize, 4, "attribute item size");
      if (!itemSize || typeof field.normalized !== "boolean")
        invalid("attribute format");
      const value = buffer(field);
      if (value.array.length % itemSize !== 0) invalid("attribute size");
      attributes[key] = { ...value, itemSize, normalized: field.normalized };
    }
    const position = attributes.position;
    if (position?.itemSize !== 3 || !position.array.length)
      invalid("positions");
    const vertices = position.array.length / 3;
    if (
      Object.values(attributes).some(
        (attribute) => attribute.array.length / attribute.itemSize !== vertices,
      )
    )
      invalid("attribute vertex count");
    const index =
      data.index === undefined ? undefined : buffer(data.index, true);
    if (index?.array.some((entry) => entry >= vertices))
      invalid("geometry indices");
    const size = index?.array.length ?? vertices;
    let groupEnd = 0;
    let maxMaterial = 0;
    const groups = list(
      data.groups ?? [],
      sceneLimits.groups,
      "geometry groups",
    ).map((entry) => {
      const group = record(entry);
      const start = integer(group.start, size, "group start");
      const count = integer(group.count, size - start, "group size");
      const materialIndex = integer(
        group.materialIndex,
        sceneLimits.materials - 1,
        "group material",
      );
      if (start < groupEnd) invalid("overlapping or unordered groups");
      groupEnd = start + count;
      maxMaterial = Math.max(maxMaterial, materialIndex);
      return { start, count, materialIndex };
    });
    geometryById.set(id, { size, maxMaterial });
    return {
      uuid: id,
      type: "BufferGeometry",
      data: index ? { attributes, index, groups } : { attributes, groups },
    };
  });

  const materialIds = new Set<string>();
  const materials = list(
    wire.materials ?? [],
    sceneLimits.materials,
    "materials",
  ).map((entry) => {
    const raw = record(entry);
    const id = uuid(raw.uuid);
    if (
      typeof raw.type !== "string" ||
      !materialTypes.has(raw.type) ||
      materialIds.has(id)
    )
      invalid("material type or ID");
    materialIds.add(id);
    const fields = Object.entries(raw);
    if (fields.length > 128) invalid("material properties");
    const material: Record<string, unknown> = { uuid: id, type: raw.type };
    for (const [key, value] of fields) {
      if (
        key === "uuid" ||
        key === "type" ||
        key === "userData" ||
        key === "metadata"
      )
        continue;
      if (
        key in Object.prototype ||
        key === "defines" ||
        key === "uniforms" ||
        key === "clippingPlanes" ||
        key.endsWith("Map") ||
        key === "map" ||
        key === "matcap"
      )
        invalid("material property");
      if (
        value === null &&
        [
          "shadowSide",
          "blendSrcAlpha",
          "blendDstAlpha",
          "blendEquationAlpha",
          "attenuationDistance",
        ].includes(key)
      )
        continue;
      if (key === "envMapRotation") {
        const [x, y, z, order] = list(value, 4, "material rotation");
        if (
          ![x, y, z].every(validCoordinate) ||
          typeof order !== "string" ||
          !/^(XYZ|YXZ|ZXY|ZYX|YZX|XZY)$/.test(order)
        )
          invalid("material rotation");
        material[key] = [x, y, z, order];
        continue;
      }
      if (
        typeof value === "boolean" ||
        validCoordinate(value) ||
        (typeof value === "string" && value.length <= sceneLimits.label)
      ) {
        material[key] = value;
      } else if (
        [
          "normalScale",
          "clearcoatNormalScale",
          "iridescenceThicknessRange",
        ].includes(key)
      ) {
        const pair = numberArray(value, 2, "material property");
        if (pair.length !== 2) invalid("material property");
        material[key] = pair;
      } else {
        invalid("material property");
      }
    }
    return material;
  });

  const objectIds = new Set<string>();
  let drawn = 0;
  function object(entry: unknown, depth: number): ObjectData {
    if (depth > sceneLimits.depth || objectIds.size >= sceneLimits.objects)
      invalid("object count or depth");
    const raw = record(entry);
    const id = uuid(raw.uuid);
    if (
      typeof raw.type !== "string" ||
      !objectTypes.has(raw.type) ||
      objectIds.has(id)
    )
      invalid("object type or ID");
    objectIds.add(id);
    const matrix = numberArray(raw.matrix, 16, "transform");
    if (
      matrix.length !== 16 ||
      (raw.visible !== undefined && typeof raw.visible !== "boolean") ||
      (raw.matrixAutoUpdate !== undefined &&
        typeof raw.matrixAutoUpdate !== "boolean")
    )
      invalid("transform or visibility");
    const result: ObjectData = {
      uuid: id,
      type: raw.type,
      matrix,
      matrixAutoUpdate: raw.matrixAutoUpdate !== false,
      visible: raw.visible !== false,
      children: [],
    };
    if (raw.type !== "Group" && raw.type !== "Object3D") {
      const geometry = uuid(raw.geometry);
      const shape = geometryById.get(geometry);
      if (!shape) invalid("geometry reference");
      drawn += shape.size;
      if (drawn > sceneLimits.elements) invalid("total draw size");
      const material = Array.isArray(raw.material)
        ? list(raw.material, sceneLimits.materials, "material references").map(
            uuid,
          )
        : uuid(raw.material);
      const references = Array.isArray(material) ? material : [material];
      if (
        !references.length ||
        references.some((id) => !materialIds.has(id)) ||
        (Array.isArray(material) && shape.maxMaterial >= material.length)
      )
        invalid("material reference");
      result.geometry = geometry;
      result.material = material;
    }
    result.children = list(
      raw.children ?? [],
      sceneLimits.objects - objectIds.size,
      "children",
    ).map((child) => object(child, depth + 1));
    return result;
  }

  const root = object(wire.object, 0);
  if (root.type !== "Group") invalid("root");
  return { object: root, materials, geometries };
}

function parseScene(message: unknown) {
  if (typeof message !== "string" || message.length > 12_000_000) {
    throw new Error("Scene data exceeds the viewer limit or is invalid.");
  }
  const data = record(JSON.parse(message));
  if (typeof data.error === "string") throw new Error(data.error.slice(0, 400));
  const ids = new Set<string>();
  const registrations = list(
    data.parts,
    sceneLimits.objects - 1,
    "part registrations",
  ).map((entry) => {
    const fields = list(entry, 2, "part registration");
    const id = name(fields[0]);
    const label = name(fields[1]);
    if (ids.has(id)) invalid("duplicate part ID");
    ids.add(id);
    return { id, label };
  });
  const views = list(data.views, sceneLimits.views, "views").map((entry) => {
    const view = record(entry);
    const position = point(view.position);
    const target = point(view.target);
    if (position.every((coordinate, axis) => coordinate === target[axis]))
      invalid("camera position and target");
    return { label: name(view.label), position, target };
  });
  const layers = list(data.layers, sceneLimits.layers, "layers").map(
    (entry) => {
      const layer = record(entry);
      const references = list(
        layer.ids,
        registrations.length,
        "layer references",
      ).map(name);
      if (
        new Set(references).size !== references.length ||
        references.some((id) => !ids.has(id))
      )
        invalid("layer references");
      return { label: name(layer.label), ids: references };
    },
  );
  const model = readModel(data.model);
  if (
    !registrations.length ||
    registrations.length !== model.object.children.length
  )
    invalid("part count");
  const root = new ObjectLoader().parse(model);
  const parts = registrations.map(({ id, label }, index) => {
    const object = root.children[index];
    if (!object) invalid("part registration");
    return { id, label, object };
  });
  return { root, parts, views, layers };
}

export function loadScene(bundle: string, source: string) {
  return new Promise<ReturnType<typeof parseScene>>((resolve, reject) => {
    if (!source.trim()) throw new Error("This scene has no source yet.");
    if (source.length > 250_000)
      throw new Error("Scene source exceeds the viewer limit.");

    const program = `${bundle}\n;SceneAuthor.run(function (THREE, api) {\n"use strict";\n${source}\n});`;
    const url = URL.createObjectURL(
      new Blob([program], { type: "text/javascript" }),
    );
    let worker: Worker;
    try {
      worker = new Worker(url, { name: "scene-author" });
    } catch (error) {
      URL.revokeObjectURL(url);
      throw error;
    }
    const finish = () => {
      worker.terminate();
      URL.revokeObjectURL(url);
      clearTimeout(timeout);
    };
    const timeout = setTimeout(() => {
      finish();
      reject(new Error("Scene generation timed out."));
    }, 5000);
    worker.onmessage = ({ data }) => {
      finish();
      try {
        resolve(parseScene(data));
      } catch (error) {
        reject(error);
      }
    };
    worker.onerror = (event) => {
      event.preventDefault();
      finish();
      reject(
        new Error(event.message || "Scene code could not run in the sandbox."),
      );
    };
    worker.onmessageerror = () => {
      finish();
      reject(new Error("Scene data could not be read."));
    };
  });
}
