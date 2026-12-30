import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { useAction, useSelection } from "@earendil-works/pi-roam/v1/web";
import { useMemo } from "react";
import { groupsByHost, runsOn } from "./hosts.ts";
import { recentRows } from "./recent-rows.ts";
import { RecentSessions } from "./selections.ts";
import { useHosts } from "./use-hosts.ts";

export function useRecents(root: WorkspaceId) {
  const hosts = useHosts();
  const { run, pending, error } = useAction();
  const recents = useSelection(RecentSessions, {
    workspace: root,
    screen: CodingApp,
  });
  const listed = recents.kind === "ready" ? recents.rows : undefined;
  const rows = useMemo(() => recentRows(listed ?? []), [listed]);
  if (recents.kind !== "ready") return recents;
  const { more, moreAfter } = recents;
  const shown = rows.filter(({ workspace }) => runsOn(hosts, workspace));
  return {
    kind: "ready",
    workspaces: rows.map(({ workspace }) => workspace),
    groups: groupsByHost(shown, hosts),
    empty: shown.length === 0 && !moreAfter,
    more: moreAfter ? { load: () => run(more), pending } : undefined,
    error,
  } as const;
}
