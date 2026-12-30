import {
  bool,
  method,
  obj,
  Session,
  SessionId,
} from "@earendil-works/pi-roam/v1";
import { Revision } from "../../../plugins/studio/src/contract.ts";
import { fixturePlugin } from "./plugin.ts";

export const CardHistory = fixturePlugin.remote("history", {
  version: 1,
  params: { session: SessionId },
  hostAddress: ({ session }) => Session({ session }),
  admission: obj({}),
  methods: {
    seed: method(
      obj({
        withRevision: bool(),
        duplicateTitle: bool(),
        repeatedParts: bool(),
      }),
      Revision,
    ),
  },
});

export const brief = "Private design brief";
export const evidence = "Private evidence";
export const handoff = "Private design handoff";
