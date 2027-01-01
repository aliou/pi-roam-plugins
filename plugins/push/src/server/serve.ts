import {
  contribute,
  type FacetHost,
  type PiRoamPrincipal,
  untilAborted,
} from "@earendil-works/pi-roam/v1";
import { pushPlugin } from "../../plugin.ts";
import type { apnsClient } from "./apns.ts";
import { serveDevices } from "./devices.ts";
import { serveLedger } from "./notified.ts";
import { serveSettings } from "./serve-settings.ts";
import { serveProvider } from "./settings.ts";
import { type PUSH_WAITS, serveWatcher } from "./watcher.ts";

export function servePush(
  host: FacetHost<PiRoamPrincipal>,
  client: ReturnType<typeof apnsClient>,
  waits: typeof PUSH_WAITS,
) {
  serveProvider(host, client);
  serveDevices(host);
  serveSettings(host);
  serveLedger(host);
  serveWatcher(host, waits);
  contribute(host, pushPlugin.id("client"), (self) => {
    self.onLive(async (ctx) => {
      try {
        await untilAborted(ctx);
      } finally {
        client.close();
      }
    });
  });
}
