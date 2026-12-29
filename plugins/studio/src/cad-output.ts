import type { compile } from "../../../cad/index.ts";
import { sceneLimits, validCoordinate } from "./scene-limits.ts";
import { validSceneLabel } from "./web/viewer/scene-label.ts";

export type CadOutput = Awaited<ReturnType<typeof compile>>;
export type CadPart = CadOutput["parts"][number];
export type WorkerReply = { result: CadOutput } | { error: string };

const maxStepBytes = 16 * 1024 * 1024;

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

export function validateParts(input: unknown): CadPart[] {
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
  return validated;
}

export function validateOutput({ parts, step }: CadOutput): ArrayBuffer[] {
  if (
    !(step instanceof Uint8Array) ||
    !step.length ||
    step.length > maxStepBytes
  )
    throw new Error("Invalid or oversized CAD STEP output.");
  const buffers = new Set<ArrayBuffer>();
  for (const view of [
    step,
    ...validateParts(parts).map((part) => part.positions),
  ]) {
    if (
      !(view.buffer instanceof ArrayBuffer) ||
      view.byteLength !== view.buffer.byteLength
    )
      throw new Error("Invalid CAD output buffer.");
    buffers.add(view.buffer);
  }
  return [...buffers];
}
