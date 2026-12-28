import type { Preference } from "@earendil-works/pi-roam/v1";
import {
  MyPreferences,
  readPreferenceValue,
} from "@earendil-works/pi-roam/v1/preferences";
import { useHeld } from "@earendil-works/pi-roam/v1/web";
import {
  DARK_VARIANTS,
  Dark,
  LIGHT_VARIANTS,
  Light,
} from "../../palettes/variants.ts";

const CURRENT = ["current"] as const;

function useSaved<V extends string>(preference: Preference<V>): V | undefined {
  const hold = useHeld(MyPreferences, { key: preference.name }, CURRENT);
  return hold.kind === "ready"
    ? readPreferenceValue(preference, hold.held.data.current)
    : undefined;
}

export function useChosenPalettes() {
  const dark = useSaved(Dark);
  const light = useSaved(Light);
  return {
    dark: DARK_VARIANTS.find(({ key }) => key === dark),
    light: LIGHT_VARIANTS.find(({ key }) => key === light),
  };
}
