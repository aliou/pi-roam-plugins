import type { SessionId } from "@earendil-works/pi-roam/v1";
import type { ComposerButtonProps } from "@earendil-works/pi-roam/v1/web/transcript";
import type { ComponentType } from "react";
import { layoutPlugin } from "../plugin.ts";

export type SessionPlaceProps = { readonly session: SessionId };

export type LayoutPart = { readonly part: string; readonly order: number } & (
  | {
      readonly slot: "above-composer";
      readonly component: ComponentType<SessionPlaceProps>;
    }
  | {
      readonly slot: "session-status";
      readonly component: ComponentType<SessionPlaceProps>;
    }
  | {
      readonly slot: "composer-menu";
      readonly component: ComponentType<ComposerButtonProps>;
    }
);

export const LayoutParts = layoutPlugin.registry<
  readonly LayoutPart[],
  readonly LayoutPart[]
>("parts", {
  version: 1,
});
