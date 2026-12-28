import { defineFacet, forbidden, invalid } from "@earendil-works/pi-roam/v1";
import { Things, thingServer } from "@earendil-works/pi-roam/v1/server";
import { type Link, MyLink, SettingsKind } from "./src/contract.ts";
import { messages } from "./src/messages.ts";
import { ClientStore, serveClientStore } from "./src/server/client-store.ts";
import { LinkStore, serveLinkStore } from "./src/server/link-store.ts";
import { serveRoutes } from "./src/server/routes.ts";

export default defineFacet((host) => {
  serveClientStore(host);
  serveLinkStore(host);
  serveRoutes(host);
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
  host.serve(MyLink, (_params, principal, self) => {
    if (principal.kind !== "person")
      throw forbidden("tailscale-idp: a link is a person's own");
    const { person } = principal;
    const { client } = self.get(ClientStore, {});
    const linkStore = self.get(LinkStore, {});
    const links = self.list("links", [[linkStore.links.ofPerson, { person }]]);
    return {
      link: self.derive(
        [client, links.value],
        ([{ issuer, hasSecret }, { rows }]): Link => {
          if (!hasSecret) return { kind: "not-configured" };
          const link = rows.find((row) => row.issuer === issuer);
          return link === undefined
            ? { kind: "none" }
            : { kind: "linked", account: link.account };
        },
      ),
      unlink: (ctx) => linkStore.unlink({ person }, ctx),
    };
  });
});
