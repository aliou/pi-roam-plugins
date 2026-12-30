import {
  type Target,
  useLocate,
  useMessages,
  useNames,
} from "@earendil-works/pi-roam/v1/web";
import { PluginsApp } from "@earendil-works/pi-roam/v1/web/chrome";
import type { Route } from "@earendil-works/pi-roam/v1/web/kit";
import { messages } from "../../messages.ts";

export function usePageName(route: Route): string {
  const { t } = useMessages(messages);
  const target = useTargetName(
    route.kind === "target" ? route.target : undefined,
  );
  if (route.kind === "unknown") return "";
  if (route.kind !== "at" && route.piece[0] === "~inbox") return t("inbox");
  if (route.kind !== "at" && route.piece[0] === "~new") return t("newSession");
  if (route.kind === "home") {
    return route.app?.app === PluginsApp ? t("plugins") : "";
  }
  if (route.face.kind !== "settings") return target;
  return [t("settings"), target].filter(Boolean).join(" · ");
}

function useTargetName(target: Target | undefined): string {
  const names = useNames();
  const located = useLocate(target);
  if (located.kind !== "ready") return "";
  switch (located.placement) {
    case "people":
    case "group":
      return located.row.name;
    case "workspace":
      return names.place(located.row.kind, located.row.name);
    default:
      return names.thing(located.row.kind, located.row.name);
  }
}
