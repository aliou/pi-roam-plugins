import { namedContext } from "@earendil-works/pi-roam/v1/web";
import { usePaneShown } from "@earendil-works/pi-roam/v1/web/layout";
import { useContext, useLayoutEffect } from "react";
import { uiPlugin } from "../plugin.ts";

export const WideSide = namedContext<(() => () => void) | undefined>(
  uiPlugin.id("wide-side"),
  undefined,
);

export function useWideSide(): void {
  const request = useContext(WideSide);
  const shown = usePaneShown();
  useLayoutEffect(() => (shown ? request?.() : undefined), [request, shown]);
}
