import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { uiPlugin } from "../../../plugin.ts";

export const RecentSessions = uiPlugin.selection("recent-sessions", {
  kinds: [SessionWorkspace],
  depth: "below",
  sort: [{ by: "touchedAt", dir: "desc" }],
});
