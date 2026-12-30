import { bool, num } from "@earendil-works/pi-roam/v1";
import { uiWeb } from "../web-plugin.ts";

export const MIN_SHARE = 20;
export const MAX_SHARE = 75;

export const SideOpen = uiWeb.pageSlot("side-open", {
  initial: false,
  stored: { version: 1, schema: bool() },
});

export const SideShare = uiWeb.pageSlot("side-share", {
  initial: 42,
  stored: { version: 1, schema: num({ min: MIN_SHARE, max: MAX_SHARE }) },
});
