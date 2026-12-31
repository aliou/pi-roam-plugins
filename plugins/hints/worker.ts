import { defineFacet } from "@earendil-works/pi-roam/v1";
import { skillHintWorker } from "./src/worker/skill-expand.ts";

export default defineFacet((_host, self) => {
  skillHintWorker(self);
});
