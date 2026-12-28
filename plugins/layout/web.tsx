import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import {
  Components,
  componentOf,
  pageHold,
} from "@earendil-works/pi-roam/v1/web";
import { TitleBarView } from "@earendil-works/pi-roam/v1/web/chrome";
import {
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
import { layoutPlugin } from "./plugin.ts";
import { TitleBar } from "./src/bar/title-bar.tsx";
import { AboveComposer } from "./src/composer/above-composer.tsx";
import { FooterPickers } from "./src/composer/footer-pickers.tsx";
import { ModelLabel } from "./src/composer/model-label.tsx";
import { PlusMenu } from "./src/composer/plus-menu.tsx";
import { UsageRing } from "./src/composer/usage-ring.tsx";
import { LayoutParts, SideGroup, SideItem } from "./src/contract.web.ts";
import { composeParts } from "./src/layout-parts.ts";
import { messages } from "./src/messages.ts";
import { MainAndSide } from "./src/panes/main-and-side.tsx";
import { ScreenTitle } from "./src/panes/screen-title.tsx";
import { ViewsButton } from "./src/panes/views-button.tsx";
import { Rail } from "./src/rail/rail.tsx";
import { RailFoot } from "./src/rail/rail-foot.tsx";
import { SideGroupView } from "./src/side-items/side-group.tsx";
import { SideItemView } from "./src/side-items/side-item.tsx";
import {
  ChangesItem,
  FilesItem,
  TerminalsItem,
} from "./src/side-items/view-items/index.tsx";
import { StylesHold } from "./src/styles-hold.ts";

export default defineFacet((host, self) => {
  host.serve(LayoutParts, { compose: composeParts });
  pageHold(self, StylesHold);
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
  self.contribute(LayoutParts, [
    {
      slot: "side-items",
      part: layoutPlugin.id("changes"),
      order: 10,
      component: ChangesItem,
    },
    {
      slot: "side-items",
      part: layoutPlugin.id("files"),
      order: 50,
      component: FilesItem,
    },
    {
      slot: "side-items",
      part: layoutPlugin.id("terminals"),
      order: 60,
      component: TerminalsItem,
    },
  ]);
  composerPart(self, {
    slot: "controls",
    part: layoutPlugin.id("plus-menu"),
    component: PlusMenu,
  });
  composerPart(self, {
    slot: "footer",
    part: layoutPlugin.id("model-label"),
    component: ModelLabel,
  });
  composerPart(self, {
    slot: "footer",
    part: layoutPlugin.id("usage-ring"),
    component: UsageRing,
  });
  self.contribute(Translations, messages.translations);
});
