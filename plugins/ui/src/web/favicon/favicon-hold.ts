import { useWorkspace } from "@earendil-works/pi-roam/v1/web";
import { useRoute } from "@earendil-works/pi-roam/v1/web/kit";
import { useLayoutEffect } from "react";
import { iconUrl } from "./icon.ts";
import { useIconColors } from "./use-icon-colors.ts";

const ACTIVITY = ["activity"] as const;

const DOTS = {
  working: "var(--semantic-color-text-positive)",
  "needs-you": "var(--semantic-color-text-warning)",
  failed: "var(--semantic-color-text-negative)",
  none: "",
};

export function FaviconHold() {
  const route = useRoute();
  const open =
    route.kind === "target" && route.target.kind === "workspace"
      ? route.target.workspace
      : undefined;
  const hold = useWorkspace(open, ACTIVITY);
  const attention =
    hold.kind === "ready" ? hold.held.data.activity.attention : "none";
  const colors = useIconColors(DOTS[attention]);
  useLayoutEffect(() => {
    const link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (!link || !colors) return;
    const initial = link.href;
    link.href = iconUrl(colors);
    return () => {
      link.href = initial;
    };
  }, [colors]);
  return null;
}
