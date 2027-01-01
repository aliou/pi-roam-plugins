import {
  callerKeyOf,
  type FacetHost,
  forbidden,
  invalid,
  type PiRoamPrincipal,
} from "@earendil-works/pi-roam/v1";
import {
  OwnerAccess,
  Things,
  thingServer,
} from "@earendil-works/pi-roam/v1/server";
import { PushSettingsKind } from "../contract.ts";
import { DevicesStore } from "./devices.ts";
import { Provider } from "./settings.ts";

export function serveSettings(host: FacetHost<PiRoamPrincipal>) {
  thingServer(host, PushSettingsKind, {
    implement: ({ thing, caller, self }) => {
      const owner = self.get(OwnerAccess, { callerKey: callerKeyOf(caller) });
      const store = self.get(Provider, {});
      const devices = self.get(DevicesStore, {});
      const access = () => {
        if (caller.kind !== "person" || !owner.owner.value)
          throw forbidden("Push settings are for the owner.");
        return caller.person;
      };
      return {
        teamId: () =>
          self.derive([owner.owner, store.settings], ([owner, settings]) =>
            owner ? settings.teamId : "",
          ),
        keyId: () =>
          self.derive([owner.owner, store.settings], ([owner, settings]) =>
            owner ? settings.keyId : "",
          ),
        hasKey: () =>
          self.derive(
            [owner.owner, store.settings],
            ([owner, settings]) => owner && settings.hasKey,
          ),
        lastError: () =>
          self.derive([owner.owner, store.settings], ([owner, settings]) =>
            owner ? settings.lastError : "",
          ),
        configure: (change, ctx) => {
          access();
          return store.configure({ thing, change }, ctx);
        },
        sendTest: (_args, ctx) => devices.testPerson({ person: access() }, ctx),
      };
    },
    making: async ({ workspace }, ctx) => {
      const things = await ctx.get(Things, {});
      const pi = await things.pi({}, ctx);
      if (workspace !== pi)
        throw invalid("args", "Add push settings in Global.");
    },
    deleted: async (thing, ctx) => {
      const store = await ctx.get(Provider, {});
      await store.clear({ thing }, ctx);
    },
  });
}
