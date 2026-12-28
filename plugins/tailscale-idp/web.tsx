import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { thingPage } from "@earendil-works/pi-roam/v1/web";
import { profileRow } from "@earendil-works/pi-roam/v1/web/preferences";
import { tailscaleIdpPlugin } from "./plugin.ts";
import { SettingsKind } from "./src/contract.ts";
import { messages } from "./src/messages.ts";
import { AccountRow } from "./src/web/account/account-row.tsx";
import { TailscaleIcon } from "./src/web/components/tailscale-icon.tsx";
import { Settings } from "./src/web/settings/settings.tsx";
import { SETTINGS_READ } from "./src/web/settings/use-settings-form.ts";

export default defineFacet((_host, self) => {
  thingPage(self, SettingsKind, {
    title: messages.message("title"),
    icon: TailscaleIcon,
    views: [],
    configuration: true,
    settings: { component: Settings, read: SETTINGS_READ },
  });
  profileRow(self, {
    slot: "profile",
    part: tailscaleIdpPlugin.id("account"),
    component: AccountRow,
  });
  self.contribute(Translations, messages.translations);
});
