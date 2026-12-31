import type { Context, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { useSelection } from "@earendil-works/pi-roam/v1/web";
import { codingRows, type InCoding, placesOf } from "./app-places.ts";
import { railRow } from "./recent-rows.ts";
import { PinnedItems } from "./selections.ts";

export function usePinned(root: WorkspaceId, inCoding: InCoding) {
  const pinned = useSelection(PinnedItems, {
    workspace: root,
    screen: CodingApp,
  });
  if (pinned.kind !== "ready") return pinned;
  const rows = pinned.rows.map(railRow);
  return {
    kind: "ready",
    rows: codingRows(rows, inCoding),
    places: placesOf(rows),
    moreAfter: pinned.moreAfter,
    more: pinned.more,
  } as const;
}

export type More = (context: Context) => Promise<null>;
