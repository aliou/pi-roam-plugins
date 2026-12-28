import { oneOf } from "@earendil-works/pi-roam/v1";
import { senzuPlugin } from "../../plugin.ts";
import type { Palette } from "./palette.ts";
import { PALETTES } from "./palettes.ts";

type Appearance = Palette["appearance"];
type VariantOf<A extends Appearance> = Extract<
  (typeof PALETTES)[number],
  { readonly appearance: A }
>;

function variants<A extends Appearance>(
  appearance: A,
): readonly VariantOf<A>[] {
  return PALETTES.filter(
    (palette): palette is VariantOf<A> => palette.appearance === appearance,
  );
}

export const DARK_VARIANTS = variants("dark");
export const LIGHT_VARIANTS = variants("light");

export type DarkVariant = VariantOf<"dark">["key"];
export type LightVariant = VariantOf<"light">["key"];

export const Dark = senzuPlugin.preference<DarkVariant>("dark-variant", {
  version: 1,
  schema: oneOf(...DARK_VARIANTS.map(({ key }) => key)),
  default: "senzu",
});

export const Light = senzuPlugin.preference<LightVariant>("light-variant", {
  version: 1,
  schema: oneOf(...LIGHT_VARIANTS.map(({ key }) => key)),
  default: "senzu-light",
});
