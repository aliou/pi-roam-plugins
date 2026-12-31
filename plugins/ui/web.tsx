import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import {
  Components,
  componentOf,
  pageHold,
} from "@earendil-works/pi-roam/v1/web";
import { TitleBarView } from "@earendil-works/pi-roam/v1/web/chrome";
import {
  CodingRailActions,
  CodingScreenTitle,
  RailFootView,
  RailView,
  SessionHere,
  SessionStripView,
} from "@earendil-works/pi-roam/v1/web/coding";
import { PaneLayout } from "@earendil-works/pi-roam/v1/web/layout";
import {
  ComposerFooterView,
  composerPart,
} from "@earendil-works/pi-roam/v1/web/transcript";
import { uiPlugin } from "./plugin.ts";
import { SideGroup, SideItem, UiParts } from "./src/contract.web.ts";
import { messages } from "./src/messages.ts";
import { TitleBar } from "./src/web/bar/title-bar.tsx";
import { AboveComposer } from "./src/web/composer/above-composer.tsx";
import { FooterPickers } from "./src/web/composer/footer-pickers.tsx";
import { PlusMenu } from "./src/web/composer/plus-menu.tsx";
import { FaviconHold } from "./src/web/favicon/favicon-hold.ts";
import { ModelLabel } from "./src/web/model/model-label.tsx";
import { PageTitleHold } from "./src/web/page-title/page-title-hold.ts";
import { MainAndSide } from "./src/web/panes/main-and-side.tsx";
import { ScreenTitle } from "./src/web/panes/screen-title.tsx";
import { composeParts } from "./src/web/parts/ui-parts.ts";
import { PinProject, UnpinProject } from "./src/web/rail/pin-actions.ts";
import { Rail } from "./src/web/rail/rail.tsx";
import { RailFoot } from "./src/web/rail/rail-foot.tsx";
import { SideGroupView } from "./src/web/side-items/side-group.tsx";
import { SideItemView } from "./src/web/side-items/side-item.tsx";
import {
  ChangesItem,
  FilesItem,
  SessionInfoItem,
  TerminalsItem,
} from "./src/web/side-items/view-items/index.tsx";
import { StylesHold } from "./src/web/styles-hold.ts";
import { UsageRing } from "./src/web/usage/usage-ring.tsx";
import { ViewsButton } from "./src/web/views/views-button.tsx";

export default defineFacet((host, self) => {
  host.serve(UiParts, { compose: composeParts });
  self.contribute(CodingRailActions, [PinProject, UnpinProject]);
  pageHold(self, StylesHold);
  pageHold(self, PageTitleHold);
  pageHold(self, FaviconHold);
  self.contribute(Components, [
    componentOf(PaneLayout, MainAndSide, { replaces: true }),
    componentOf(SessionStripView, ViewsButton, { replaces: true }),
    componentOf(CodingScreenTitle, ScreenTitle, { replaces: true }),
    componentOf(TitleBarView, TitleBar, { replaces: true }),
    componentOf(RailFootView, RailFoot, { replaces: true }),
    componentOf(RailView, Rail, { replaces: true }),
    componentOf(SessionHere, AboveComposer, { replaces: true }),
    componentOf(SideItem, SideItemView),
    componentOf(SideGroup, SideGroupView),
    componentOf(ComposerFooterView, FooterPickers, { replaces: true }),
  ]);
  self.contribute(UiParts, [
    {
      slot: "side-items",
      part: uiPlugin.id("changes"),
      order: 10,
      component: ChangesItem,
    },
    {
      slot: "side-items",
      part: uiPlugin.id("files"),
      order: 50,
      component: FilesItem,
    },
    {
      slot: "side-items",
      part: uiPlugin.id("terminals"),
      order: 60,
      component: TerminalsItem,
    },
    {
      slot: "side-items",
      part: uiPlugin.id("session-info"),
      order: 70,
      component: SessionInfoItem,
    },
  ]);
  composerPart(self, {
    slot: "controls",
    part: uiPlugin.id("plus-menu"),
    component: PlusMenu,
  });
  composerPart(self, {
    slot: "footer",
    part: uiPlugin.id("model-label"),
    component: ModelLabel,
  });
  composerPart(self, {
    slot: "footer",
    part: uiPlugin.id("usage-ring"),
    component: UsageRing,
  });
  self.contribute(Translations, messages.translations);
});
