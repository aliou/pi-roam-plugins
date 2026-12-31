import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { useAction, useSelection } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useMemo, useState } from "react";
import { codingRows, type InCoding, placesOf } from "./app-places.ts";
import { recentRows } from "./recent-rows.ts";
import {
  effectiveChoices,
  filterActive,
  groupRecents,
  matches,
  type RecentsChoices,
} from "./recents-choices.ts";
import {
  RecentSessions,
  RecentSessionsByCreated,
  RecentSessionsByName,
} from "./selections.ts";
import { useHosts } from "./use-hosts.ts";
import { useRecentsChoices } from "./use-recents-choices.ts";

const PAGE_FLOOR = 10;

const AUTO_PAGES = 5;

const MINUTE_MS = 60_000;

export function useRecents(
  root: WorkspaceId,
  pinnedProjects: ReadonlySet<WorkspaceId>,
  inCoding: InCoding,
) {
  const hosts = useHosts();
  const [choices] = useRecentsChoices();
  const { run, pending, error } = useAction();
  const recents = useSelection(sortSelection(choices.sortBy), {
    workspace: root,
    screen: CodingApp,
  });
  const listed = recents.kind === "ready" ? recents.rows : undefined;
  const now = useNow();
  const effective = useMemo(
    () => effectiveChoices(choices, hosts?.machines ?? []),
    [choices, hosts],
  );
  const recent = useMemo(
    () => recentRows(listed ?? [], pinnedProjects),
    [listed, pinnedProjects],
  );
  const places = useMemo(() => placesOf(recent), [recent]);
  const settled = places.every((place) => inCoding.has(place));
  const rows = useMemo(() => codingRows(recent, inCoding), [recent, inCoding]);
  const narrowed = settled && rows.length < recent.length;
  const shown = useMemo(
    () => rows.filter((row) => matches(row, effective, hosts, now)),
    [rows, effective, hosts, now],
  );
  const groups = useMemo(
    () => groupRecents(shown, effective, hosts, now),
    [shown, effective, hosts, now],
  );
  const active = filterActive(effective);
  const more =
    recents.kind === "ready" && recents.moreAfter ? recents.more : undefined;

  const [pages, setPages] = useState(0);
  const choiceKey = `${effective.status}\u0000${effective.activity}\u0000${effective.machine ?? ""}\u0000${effective.sortBy}`;
  // biome-ignore lint/correctness/useExhaustiveDependencies: the count starts over at each change of choice, which the key carries
  useEffect(() => {
    setPages(0);
  }, [choiceKey]);
  useEffect(() => {
    if (
      !(active || narrowed) ||
      !settled ||
      shown.length >= PAGE_FLOOR ||
      pages >= AUTO_PAGES ||
      pending ||
      error !== undefined ||
      more === undefined
    ) {
      return;
    }
    setPages(pages + 1);
    void run(more);
  }, [
    active,
    narrowed,
    settled,
    shown.length,
    pages,
    pending,
    error,
    more,
    run,
  ]);
  if (recents.kind !== "ready") return recents;
  return {
    kind: "ready",
    rows,
    places,
    probe: effective.machine !== null || effective.groupBy === "machine",
    groups,
    empty: settled && shown.length === 0,
    filtered: active,
    more:
      more === undefined ? undefined : { load: () => void run(more), pending },
    error,
  } as const;
}

function sortSelection(sortBy: RecentsChoices["sortBy"]) {
  if (sortBy === "madeAt") return RecentSessionsByCreated;
  if (sortBy === "name") return RecentSessionsByName;
  return RecentSessions;
}

function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), MINUTE_MS);
    return () => clearInterval(tick);
  }, []);
  return now;
}
