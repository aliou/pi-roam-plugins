import { defineFacet } from "@earendil-works/pi-roam/v1";
import { serveLinkStore } from "./src/server/links/link-store.ts";
import { serveMyLink } from "./src/server/links/serve-my-link.ts";
import { serveClientStore } from "./src/server/settings/client-store.ts";
import { serveSettings } from "./src/server/settings/serve-settings.ts";
import { serveRoutes } from "./src/server/sign-in/routes.ts";

export default defineFacet((host) => {
  serveClientStore(host);
  serveLinkStore(host);
  serveRoutes(host);
  serveSettings(host);
  serveMyLink(host);
});
