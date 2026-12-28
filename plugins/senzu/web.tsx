import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { pageHold } from "@earendil-works/pi-roam/v1/web";
import { preferenceView } from "@earendil-works/pi-roam/v1/web/preferences";
import { messages } from "./src/messages.ts";
import { Dark, Light } from "./src/palettes/variants.ts";
import { ColorsHold } from "./src/web/colors/colors-hold.ts";
import { DarkPicker, LightPicker } from "./src/web/settings/pickers.tsx";

export default defineFacet((_host, self) => {
  pageHold(self, ColorsHold);
  const group = messages.message("group");
  preferenceView(self, {
    preference: Dark,
    title: messages.message("dark"),
    group,
    component: DarkPicker,
  });
  preferenceView(self, {
    preference: Light,
    title: messages.message("light"),
    group,
    component: LightPicker,
  });
  self.contribute(Translations, messages.translations);
});
