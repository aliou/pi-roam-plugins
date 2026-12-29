import type { SessionId } from "@earendil-works/pi-roam/v1";
import type { ComposerButtonProps } from "@earendil-works/pi-roam/v1/web/transcript";
import type { ComponentType, ReactNode } from "react";
import { uiPlugin } from "../plugin.ts";
import { uiWeb } from "./web/web-plugin.ts";

export { useWideSide } from "./wide.web.ts";

export type SessionPlaceProps = { readonly session: SessionId };

export type UiPart = { readonly part: string; readonly order: number } & (
  | {
      readonly slot: "above-composer";
      readonly component: ComponentType<SessionPlaceProps>;
    }
  | {
      readonly slot: "session-status";
      readonly component: ComponentType<SessionPlaceProps>;
    }
  | {
      readonly slot: "side-items";
      readonly component: ComponentType<SessionPlaceProps>;
    }
  | {
      readonly slot: "composer-menu";
      readonly component: ComponentType<ComposerButtonProps>;
    }
);

export const UiParts = uiPlugin.registry<readonly UiPart[], readonly UiPart[]>(
  "parts",
  {
    version: 1,
  },
);

export type SideItemProps = {
  readonly icon: ComponentType;
  readonly title: string;
  readonly detail?: ReactNode;
  readonly onOpen: () => void;
};

export const SideItem = uiWeb.component<SideItemProps>("side-item");

export type SideGroupProps = {
  readonly title: string;
  readonly children: ReactNode;
};

export const SideGroup = uiWeb.component<SideGroupProps>("side-group");
