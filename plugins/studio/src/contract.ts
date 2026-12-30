import {
  arr,
  int,
  method,
  nul,
  num,
  obj,
  opt,
  Session,
  SessionId,
  type Static,
  str,
  union,
} from "@earendil-works/pi-roam/v1";
import { studioPlugin } from "../plugin.ts";

const id = str({ min: 1, max: 100 });
export const Draft = obj({
  title: str({ min: 1, max: 160 }),
  source: str({ min: 1, max: 200000 }),
  artifact: opt(id),
  base: opt(int({ min: 1 })),
});
export const Revision = obj({
  artifact: id,
  version: int({ min: 1 }),
  title: str(),
  task: str(),
});
export type Revision = Static<typeof Revision>;
export type Draft = Static<typeof Draft>;
export const DESIGN_TOOL = "design_3d";
export const DesignDetails = obj({
  conversationId: int({ min: 1 }),
  publication: union([Revision, nul()]),
});
export type DesignDetails = Static<typeof DesignDetails>;
export const Manifest = obj({ revisions: arr(Revision) });
export const maxParameterEdits = 64;
const Apply = obj({
  artifact: id,
  base: int({ min: 1 }),
  task: id,
  edits: arr(
    obj({ file: id, name: str({ min: 1, max: 200000 }), value: num() }),
    {
      min: 1,
      max: maxParameterEdits,
    },
  ),
});
export type Apply = Static<typeof Apply>;
export const Library = studioPlugin.remote("library", {
  version: 1,
  params: { session: SessionId },
  hostAddress: ({ session }) => Session({ session }),
  admission: obj({}),
  state: { manifest: Manifest },
  methods: {
    source: method(obj({ task: str() }), str()),
    apply: method(Apply, Revision),
  },
  ticks: {
    read: { gives: ["manifest", "source"] },
    send: { gives: ["apply"] },
  },
});
