import { useLayoutEffect } from "react";
import { rememberColors } from "./remember-colors.ts";
import { propertiesOf } from "./tokens.ts";
import { useChosenPalettes } from "./use-chosen-palettes.ts";

export function ColorsHold() {
  const { dark, light } = useChosenPalettes();
  useLayoutEffect(() => {
    if (dark === undefined || light === undefined) return;
    const properties = propertiesOf(dark, light);
    const { style } = document.documentElement;
    for (const [name, value] of Object.entries(properties))
      style.setProperty(name, value);
    rememberColors(properties);
    return () => {
      for (const name of Object.keys(properties)) style.removeProperty(name);
    };
  }, [dark, light]);
  return null;
}
