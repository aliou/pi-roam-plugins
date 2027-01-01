import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { thingPage } from "@earendil-works/pi-roam/v1/web";
import { PushSettingsKind, SETTINGS_READ } from "./src/contract.ts";
import { messages } from "./src/messages.ts";
import { PushIcon, PushSettings } from "./src/web/settings.tsx";

export default defineFacet((_host, self) => {
  thingPage(self, PushSettingsKind, {
    title: messages.message("title"),
    icon: PushIcon,
    configuration: true,
    views: [],
    settings: { component: PushSettings, read: SETTINGS_READ },
  });
  self.contribute(Translations, messages.translations);
});
