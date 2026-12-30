import {
  method,
  obj,
  oneOf,
  Session,
  SessionId,
  type Static,
} from "@earendil-works/pi-roam/v1";
import { Revision } from "../../../plugins/studio/src/contract.ts";
import { fixturePlugin } from "./plugin.ts";

export const CardRevision = oneOf("initial", "historical", "latest");
export type CardRevision = Static<typeof CardRevision>;

export const CardHistory = fixturePlugin.remote("history", {
  version: 1,
  params: { session: SessionId },
  hostAddress: ({ session }) => Session({ session }),
  admission: obj({}),
  methods: {
    seed: method(
      obj({ card: CardRevision }),
      obj({ first: Revision, publication: Revision }),
    ),
    advance: method(Revision, Revision),
    derive: method(Revision, Revision),
  },
});

export const brief = "Private design brief";
export const evidence = "Private evidence";
export const handoff = "Private design handoff";
