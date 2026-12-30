import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import {
  composerPart,
  SessionParts,
  sidePart,
  toolCard,
} from "@earendil-works/pi-roam/v1/web/transcript";
import { UiParts } from "../ui/src/contract.web.ts";
import { studioPlugin } from "./plugin.ts";
import { DESIGN_TOOL } from "./src/contract.ts";
import { messages } from "./src/messages.ts";
import { ChangeComposer } from "./src/web/change-composer.ts";
import { designCard } from "./src/web/design-card/design-card.tsx";
import { messages as cardMessages } from "./src/web/design-card/messages.ts";
import {
  BuildIcon,
  BuildItems,
  BuildName,
  BuildPane,
} from "./src/web/pane.tsx";
import { Pane, route } from "./src/web/pane-route.ts";

export default defineFacet((_host, self) => {
  self.contribute(SessionParts, [
    sidePart({
      token: Pane,
      title: messages.message("title"),
      icon: BuildIcon,
      component: BuildPane,
      route,
      opens: "open",
      tabs: "each",
      tabName: BuildName,
      keepMounted: true,
    }),
  ]);
  self.contribute(UiParts, [
    {
      slot: "side-items",
      part: studioPlugin.id("items"),
      order: 40,
      component: BuildItems,
    },
  ]);
  composerPart(self, {
    part: studioPlugin.id("change-composer"),
    slot: "below",
    component: ChangeComposer,
  });
  toolCard(self, DESIGN_TOOL, designCard);
  self.contribute(Translations, [
    ...messages.translations,
    ...cardMessages.translations,
  ]);
});
