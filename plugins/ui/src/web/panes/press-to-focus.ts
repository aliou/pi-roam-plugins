import type {
  PaneId,
  PaneLayoutProps,
} from "@earendil-works/pi-roam/v1/web/layout";
import type { PointerEvent } from "react";

const CONTROLS =
  "a, button, input, select, textarea, [contenteditable], [role=button], [role=tab], [role=treeitem]";

export function pressToFocus(
  pane: PaneId,
  { focused, onFocus }: Pick<PaneLayoutProps, "focused" | "onFocus">,
) {
  return (event: PointerEvent) => {
    if (event.button !== 0 || pane === focused) return;
    if (
      event.target instanceof Element &&
      event.target.closest(CONTROLS) !== null
    )
      return;
    onFocus(pane, { by: "press" });
  };
}
