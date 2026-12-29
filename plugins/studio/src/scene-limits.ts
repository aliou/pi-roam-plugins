import { sceneLabelLimit } from "./web/viewer/scene-label.ts";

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

export function validCoordinate(value: unknown): value is number {
  return typeof value === "number" && Math.abs(value) <= sceneLimits.magnitude;
}
