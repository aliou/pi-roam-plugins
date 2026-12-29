import { contribute, defineFacet } from "@earendil-works/pi-roam/v1";
import {
  defineExtension,
  WorkerRuntime,
} from "@earendil-works/pi-roam/v1/worker";
import { HarnessPlugins } from "@earendil-works/pi-roam/v1/worker/harness";
import { sessionEnvPlugin } from "./plugin.ts";
import { sessionEnvWrap } from "./src/worker/bash-env.ts";

export default defineFacet((host) => {
  contribute(host, sessionEnvPlugin.id("bash-env"), (self) => {
    const session = self.registry(WorkerRuntime).value.session;
    self.contribute(HarnessPlugins, [
      defineExtension({
        name: sessionEnvPlugin.id("extension"),
        wraps: [sessionEnvWrap(session)],
      }),
    ]);
  });
});
