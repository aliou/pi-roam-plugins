import { defineFacet, str } from "@earendil-works/pi-roam/v1";
import { thingServer } from "@earendil-works/pi-roam/v1/server";
import { hintsPlugin } from "./plugin.ts";
import { HintsKind } from "./src/contract.ts";
import { serveSkillScan } from "./src/server/skills/serve-skill-scan.ts";

const CompletionFile = hintsPlugin.thingValue(HintsKind, "completion-file", {
  version: 1,
  schema: str(),
  empty: "",
});

export default defineFacet((host) => {
  thingServer(host, HintsKind, {
    values: [CompletionFile],
    implement: ({ thing, self }) => {
      const value = CompletionFile.at(self, thing);
      return {
        "completion-file": () => value.value,
        set: async ({ "completion-file": completionFile }, ctx) => {
          await value.update(() => completionFile, ctx);
          return null;
        },
      };
    },
    making: async ({ thing, input }, ctx) => {
      await CompletionFile.start(thing, input["completion-file"] ?? "", ctx);
    },
  });
  serveSkillScan(host);
});
