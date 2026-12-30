import { defineFacet } from "@earendil-works/pi-roam/v1";
import { serveSelections } from "@earendil-works/pi-roam/v1/server";
import { RecentSessions } from "./src/web/rail/selections.ts";

export default defineFacet((host) => {
  serveSelections(host, [RecentSessions]);
});
