import { defineFacet } from "@earendil-works/pi-roam/v1";
import { PageHeadScripts } from "@earendil-works/pi-roam/v1/server";
import { Preferences } from "@earendil-works/pi-roam/v1/server/preferences";
import { Dark, Light } from "./src/palettes/variants.ts";
import { COLORS_HEAD_SCRIPT } from "./src/server/colors-head-script.ts";

export default defineFacet((_host, self) => {
  self.contribute(Preferences, [Dark, Light]);
  self.contribute(PageHeadScripts, {
    source: COLORS_HEAD_SCRIPT,
    when: "always",
  });
});
