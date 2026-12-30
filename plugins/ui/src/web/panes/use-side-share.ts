import { usePageSlot } from "@earendil-works/pi-roam/v1/web";
import { type RefObject, useCallback, useState } from "react";
import { MAX_SHARE, MIN_SHARE, SideShare } from "./page-slots.ts";
import {
  resizeSide,
  sideShare,
  sideSizing,
  toggleSideExpansion,
} from "./side-sizing.ts";

const STEP = 2;

function within(share: number): number {
  return Math.min(MAX_SHARE, Math.max(MIN_SHARE, Math.round(share)));
}

export function useSideShare(
  root: RefObject<HTMLElement | null>,
  side: RefObject<HTMLElement | null>,
  pane: string | undefined,
  open: boolean,
) {
  const [saved, setSaved] = usePageSlot(SideShare);
  const [requests, setRequests] = useState(0);
  const requestWide = useCallback(() => {
    setRequests((count) => count + 1);
    return () => setRequests((count) => count - 1);
  }, []);
  const wide = pane !== undefined && requests > 0;
  const [before, setSizing] = useState(() =>
    sideSizing(undefined, pane, wide, open),
  );
  const sizing = sideSizing(before, pane, wide, open);
  if (sizing !== before) setSizing(sizing);
  const share = sideShare(sizing, saved);
  const shareAt = (x: number | undefined) => {
    if (x === undefined) return share;
    const box = root.current?.getBoundingClientRect();
    if (!box?.width) return share;
    return ((box.right - x) / box.width) * 100;
  };
  const resize = (next: number) => {
    if (!wide) setSaved(next);
    setSizing(resizeSide(sizing, next));
  };
  return {
    share,
    manual: sizing.manual || sizing.preview !== undefined,
    expanded: sizing.expanded,
    requestWide,
    toggleExpanded: () => setSizing(toggleSideExpansion),
    drag: (x: number) => setSizing({ ...sizing, preview: within(shareAt(x)) }),
    cancel: () => setSizing((current) => ({ ...current, preview: undefined })),
    drop: (x: number) => resize(within(shareAt(x))),
    step: (direction: number) => {
      const current = shareAt(side.current?.getBoundingClientRect().left);
      resize(within(current + direction * STEP));
    },
  };
}
