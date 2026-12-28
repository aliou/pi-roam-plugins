import {
  type FacetHost,
  invalid,
  type PiRoamPrincipal,
} from "@earendil-works/pi-roam/v1";
import { Things, thingServer } from "@earendil-works/pi-roam/v1/server";
import { SettingsKind } from "../../contract.ts";
import { messages } from "../../messages.ts";
import { ClientStore } from "./client-store.ts";

export function serveSettings(host: FacetHost<PiRoamPrincipal>): void {
  thingServer(host, SettingsKind, {
    implement: ({ thing, self }) => {
      const store = self.get(ClientStore, {});
      return {
        issuer: () => self.derive([store.client], ([client]) => client.issuer),
        clientId: () =>
          self.derive([store.client], ([client]) => client.clientId),
        hasSecret: () =>
          self.derive([store.client], ([client]) => client.hasSecret),
        configure: (change, ctx) => store.configure({ thing, change }, ctx),
      };
    },
    making: async ({ workspace }, ctx) => {
      const things = await ctx.get(Things, {});
      const global = await things.pi({}, ctx);
      if (workspace !== global)
        throw invalid("args", "tailscale-idp: settings outside Global", {
          message: messages.message("globalOnly"),
        });
    },
    deleted: async (thing, ctx) => {
      const store = await ctx.get(ClientStore, {});
      await store.clear({ thing }, ctx);
    },
  });
}
