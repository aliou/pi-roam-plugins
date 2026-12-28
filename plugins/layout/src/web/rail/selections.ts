import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { layoutPlugin } from "../../../plugin.ts";

export const RecentSessions = layoutPlugin.selection("recent-sessions", {
  kinds: [SessionWorkspace],
  depth: "below",
  sort: [{ by: "touchedAt", dir: "desc" }],
});
