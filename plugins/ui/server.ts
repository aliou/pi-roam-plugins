import { defineFacet } from "@earendil-works/pi-roam/v1";
import { serveSelections } from "@earendil-works/pi-roam/v1/server";
import {
  PinnedItems,
  RecentSessions,
  RecentSessionsByCreated,
  RecentSessionsByName,
} from "./src/web/rail/selections.ts";

export default defineFacet((host) => {
  serveSelections(host, [
    RecentSessions,
    RecentSessionsByCreated,
    RecentSessionsByName,
    PinnedItems,
  ]);
});
