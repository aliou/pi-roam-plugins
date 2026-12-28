import { REMEMBERED_COLORS } from "../remembered-colors.ts";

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
