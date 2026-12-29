import {
  arr,
  int,
  method,
  obj,
  opt,
  Session,
  SessionId,
  type Static,
  str,
} from "@earendil-works/pi-roam/v1";
import { buildsPlugin } from "../plugin.ts";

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
export const Manifest = obj({ revisions: arr(Revision) });
export const Library = buildsPlugin.remote("library", {
  version: 1,
  params: { session: SessionId },
  hostAddress: ({ session }) => Session({ session }),
  admission: obj({}),
  state: { manifest: Manifest },
  methods: { source: method(obj({ task: str() }), str()) },
  ticks: { read: { gives: ["manifest", "source"] } },
});
