import { type Mark, marked } from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { uiPlugin } from "../../../plugin.ts";

export const PINNED_MARK = "pi.coding.pinned";

const PinnedMark = { name: PINNED_MARK } as const satisfies Pick<
  Mark<boolean>,
  "name"
>;

export const PinnedItems = uiPlugin.selection("pinned", {
  kinds: [SessionWorkspace, Project],
  depth: "below",
  where: marked(PinnedMark, true),
  sort: [{ by: "touchedAt", dir: "desc" }],
});

export const RecentSessions = uiPlugin.selection("recent-sessions", {
  kinds: [SessionWorkspace],
  depth: "below",
  sort: [{ by: "touchedAt", dir: "desc" }],
});

export const RecentSessionsByCreated = uiPlugin.selection(
  "recent-sessions-by-created",
  {
    kinds: [SessionWorkspace],
    depth: "below",
    sort: [{ by: "madeAt", dir: "desc" }],
  },
);

export const RecentSessionsByName = uiPlugin.selection(
  "recent-sessions-by-name",
  {
    kinds: [SessionWorkspace],
    depth: "below",
    sort: [{ by: "name", dir: "asc" }],
  },
);
