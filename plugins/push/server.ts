import { defineFacet } from "@earendil-works/pi-roam/v1";
import { APNS_ORIGINS, apnsClient } from "./src/server/apns.ts";
import { servePush } from "./src/server/serve.ts";
import { PUSH_WAITS } from "./src/server/watcher.ts";

export default defineFacet((host) => {
  servePush(host, apnsClient(APNS_ORIGINS, 1_000, 10 * 60_000), PUSH_WAITS);
});
