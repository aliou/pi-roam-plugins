import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { pageHold } from "@earendil-works/pi-roam/v1/web";
import { preferenceView } from "@earendil-works/pi-roam/v1/web/preferences";
import { ColorsHold } from "./src/colors-hold.tsx";
import { messages } from "./src/messages.ts";
import { DarkPicker, LightPicker } from "./src/pickers.tsx";
import { Dark, Light } from "./src/variants.ts";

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
