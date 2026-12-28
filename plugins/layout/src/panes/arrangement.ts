import {
  groupOf,
  groupsOf,
  type PaneGroupId,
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
): Arrangement<P> | undefined {
  const main = panes.find(({ closable }) => !closable) ?? panes[0];
  if (main === undefined) return undefined;
  const views = panes.filter(({ pane }) => pane !== main.pane);
  const active = groupsOf(tree).map((group) => group.active);
  const candidates = [focused, previous, ...active, views.at(-1)?.pane];
  const shown = candidates
    .map((id) => views.find(({ pane }) => pane === id))
    .find((view) => view !== undefined);
  return { main, views, shown };
}

export function groupIdOf(
  tree: PaneNode,
  pane: PaneId,
): PaneGroupId | undefined {
  return groupOf(tree, pane)?.paneGroup;
}

export function pendingPanes(tree: PaneNode): ReadonlySet<PaneId> {
  return new Set(
    groupsOf(tree).flatMap((group) =>
      group.pending === null ? [] : [group.pending],
    ),
  );
}
