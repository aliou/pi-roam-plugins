import type {
  Pane,
  PaneId,
  PaneLayoutProps,
} from "@earendil-works/pi-roam/v1/web/layout";
import type { KeyboardEvent } from "react";

const STEPS: Readonly<Record<string, number>> = {
  ArrowLeft: -1,
  ArrowRight: 1,
};

export type SideTabsModel = Pick<PaneLayoutProps, "onChange" | "onFocus"> & {
  readonly views: readonly Pane[];
  readonly shown: Pane | undefined;
};

export function useSideTabs({
  onChange,
  onFocus,
  views,
  shown,
}: SideTabsModel) {
  const show = (pane: PaneId) => {
    onChange({ kind: "activate", pane });
    onFocus(pane, { by: "tab" });
  };
  const step = (event: KeyboardEvent<HTMLElement>) => {
    const by = STEPS[event.key];
    if (by === undefined || shown === undefined) return;
    event.preventDefault();
    const next = views.at((views.indexOf(shown) + by) % views.length);
    if (next === undefined) return;
    show(next.pane);
    event.currentTarget
      .querySelector<HTMLElement>(`[data-ad-tab="${CSS.escape(next.pane)}"]`)
      ?.focus();
  };
  return { show, step };
}
