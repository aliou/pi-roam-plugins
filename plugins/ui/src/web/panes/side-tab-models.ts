import type { Pane, PaneTabModel } from "@earendil-works/pi-roam/v1/web/layout";

export function sideTabModels(
  views: readonly Pane[],
  shown: Pane | undefined,
  pending: ReadonlySet<Pane["pane"]>,
): PaneTabModel[] {
  return views.map((view) => ({
    pane: view.pane,
    title: view.title,
    icon: view.icon,
    unseen: view.unseen === true,
    closable: view.closable,
    pending: pending.has(view.pane),
    active: view === shown,
    mark: { "data-pane-tab": view.pane },
  }));
}
