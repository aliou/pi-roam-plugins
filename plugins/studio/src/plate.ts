import {
  arr,
  checkValue,
  num,
  obj,
  type Static,
} from "@earendil-works/pi-roam/v1";
import { makePlate } from "./solids/index.ts";

export const PlateSpec = obj({
  width: num(),
  depth: num(),
  thickness: num(),
  radius: num(),
  holes: arr(obj({ x: num(), z: num(), diameter: num() }), { max: 32 }),
});
const marker = "plate:1\n";

export function plateSource(plate: Static<typeof PlateSpec>) {
  return marker + JSON.stringify(plate);
}
export function readPlate(source: string) {
  if (!source.startsWith(marker)) return;
  const value = JSON.parse(source.slice(marker.length));
  if (checkValue(PlateSpec, value) !== undefined)
    throw new Error("Invalid plate dimensions.");
  return makePlate(value);
}
