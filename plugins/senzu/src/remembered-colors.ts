import { senzuPlugin } from "../plugin.ts";
import type { Properties } from "./tokens.ts";

const REMEMBERED_COLORS = senzuPlugin.id("remembered-colors");

export function rememberColors(properties: Properties): void {
  try {
    localStorage.setItem(REMEMBERED_COLORS, JSON.stringify(properties));
  } catch {
    return;
  }
}

export const COLORS_HEAD_SCRIPT = `(() => {
  try {
    const properties = JSON.parse(localStorage.getItem(${JSON.stringify(REMEMBERED_COLORS)}) ?? "{}");
    for (const [name, value] of Object.entries(properties)) {
      if (name.startsWith("--semantic-color-")) document.documentElement.style.setProperty(name, value);
    }
  } catch {
    return;
  }
})();`;
