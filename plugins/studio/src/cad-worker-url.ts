import { method, Server, str } from "@earendil-works/pi-roam/v1";
import { studioPlugin } from "../plugin.ts";

export const CadWorkerUrl = studioPlugin.remote("cad-worker-url", {
  version: 1,
  params: {},
  hostAddress: () => Server(),
  state: {},
  methods: { address: method({}, str()) },
});
