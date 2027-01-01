import {
  groupsOf,
  type PaneId,
  type PaneNode,
} from "@earendil-works/pi-roam/v1/web/layout";

export const TRACE_BUILD = "f8431f1-trace2";

export function traceArrange(
  panes: readonly { readonly pane: PaneId }[],
  tree: PaneNode,
  focused: PaneId | undefined,
  previous: PaneId | undefined,
  intent: string | undefined,
  shown: PaneId | undefined,
): void {
  const groups = groupsOf(tree).map((g) => ({
    tabs: g.tabs.map(String),
    active: g.active === null ? null : String(g.active),
    pending: g.pending === null ? null : String(g.pending),
  }));
  const line = JSON.stringify({
    build: TRACE_BUILD,
    at: Date.now(),
    intent: intent ?? null,
    focused: focused === undefined ? null : String(focused),
    previous: previous === undefined ? null : String(previous),
    shown: shown === undefined ? null : String(shown),
    panes: panes.map((p) => String(p.pane)),
    groups,
  });
  if (intent === undefined && shown === previous) return;
  reportError(new Error(`AD-TRACE ${line}`));
}
