import type { Preference } from "@earendil-works/pi-roam/v1";
import {
  MyPreferences,
  readPreferenceValue,
} from "@earendil-works/pi-roam/v1/preferences";
import { useHeld } from "@earendil-works/pi-roam/v1/web";
import { useLayoutEffect } from "react";
import { rememberColors } from "./remembered-colors.ts";
import { propertiesOf } from "./tokens.ts";
import { DARK_VARIANTS, Dark, LIGHT_VARIANTS, Light } from "./variants.ts";

const CURRENT = ["current"] as const;

function useSaved<V extends string>(preference: Preference<V>): V | undefined {
  const hold = useHeld(MyPreferences, { key: preference.name }, CURRENT);
  return hold.kind === "ready"
    ? readPreferenceValue(preference, hold.held.data.current)
    : undefined;
}

export function ColorsHold() {
  const darkKey = useSaved(Dark);
  const lightKey = useSaved(Light);
  useLayoutEffect(() => {
    const dark = DARK_VARIANTS.find(({ key }) => key === darkKey);
    const light = LIGHT_VARIANTS.find(({ key }) => key === lightKey);
    if (dark === undefined || light === undefined) return;
    const properties = propertiesOf(dark, light);
    const { style } = document.documentElement;
    for (const [name, value] of Object.entries(properties))
      style.setProperty(name, value);
    rememberColors(properties);
    return () => {
      for (const name of Object.keys(properties)) style.removeProperty(name);
    };
  }, [darkKey, lightKey]);
  return null;
}
