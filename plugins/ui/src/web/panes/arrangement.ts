import {
  groupsOf,
  type PaneId,
  type PaneNode,
} from "@earendil-works/pi-roam/v1/web/layout";

export type Placed = { readonly pane: PaneId; readonly closable: boolean };

export type Arrangement<P extends Placed> = {
  readonly main: P;
  readonly views: readonly P[];
  readonly shown: P | undefined;
};

export function arrange<P extends Placed>(
  panes: readonly P[],
  tree: PaneNode,
  focused: PaneId | undefined,
  previous: PaneId | undefined,
  intent: "open" | "focus" | undefined = undefined,
): Arrangement<P> | undefined {
  const main = panes.find(({ closable }) => !closable) ?? panes[0];
  if (main === undefined) return undefined;
  const order = groupsOf(tree).flatMap((group) => group.tabs);
  const views = order.flatMap((pane) => {
    const view = panes.find((each) => each.pane === pane && pane !== main.pane);
    return view === undefined ? [] : [view];
  });
  const active = groupsOf(tree)
    .map((group) => group.active)
    .filter((pane) => pane !== null);
  const candidates =
    intent === "open"
      ? [focused, ...[...active].toReversed(), previous, views.at(-1)?.pane]
      : intent === "focus"
        ? [focused, previous, ...active, views.at(-1)?.pane]
        : [previous, focused, ...active, views.at(-1)?.pane];
  const shown = candidates
    .map((id) => views.find(({ pane }) => pane === id))
    .find((view) => view !== undefined);
  return { main, views, shown };
}

export function pendingPanes(tree: PaneNode): ReadonlySet<PaneId> {
  return new Set(
    groupsOf(tree).flatMap((group) =>
      group.pending === null ? [] : [group.pending],
    ),
  );
}
