import { method, Server, str } from "@earendil-works/pi-roam/v1";
import { buildsPlugin } from "../plugin.ts";
export const Frame = buildsPlugin.remote("frame-url", {
  version: 1,
  params: {},
  hostAddress: () => Server(),
  state: {},
  methods: { address: method({}, str()) },
});
