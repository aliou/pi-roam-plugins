import { REMEMBERED_COLORS } from "../../remembered-colors.ts";
import type { Properties } from "./tokens.ts";

export function rememberColors(properties: Properties): void {
  try {
    localStorage.setItem(REMEMBERED_COLORS, JSON.stringify(properties));
  } catch {
    return;
  }
}
