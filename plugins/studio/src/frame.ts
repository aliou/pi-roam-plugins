import { method, Server, str } from "@earendil-works/pi-roam/v1";
import { studioPlugin } from "../plugin.ts";
export const Frame = studioPlugin.remote("frame-url", {
  version: 1,
  params: {},
  hostAddress: () => Server(),
  state: {},
  methods: { address: method({}, str()) },
});
