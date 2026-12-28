import { defineFacet } from "@earendil-works/pi-roam/v1";
import { PageHeadScripts } from "@earendil-works/pi-roam/v1/server";
import { Preferences } from "@earendil-works/pi-roam/v1/server/preferences";
import { COLORS_HEAD_SCRIPT } from "./src/remembered-colors.ts";
import { Dark, Light } from "./src/variants.ts";

export default defineFacet((_host, self) => {
  self.contribute(Preferences, [Dark, Light]);
  self.contribute(PageHeadScripts, {
    source: COLORS_HEAD_SCRIPT,
    when: "always",
  });
});
