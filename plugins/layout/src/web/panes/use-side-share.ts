import { usePageSlot } from "@earendil-works/pi-roam/v1/web";
import type { RefObject } from "react";
import { MAX_SHARE, MIN_SHARE, SideShare } from "./page-slots.ts";

const STEP = 2;

function within(share: number): number {
  return Math.min(MAX_SHARE, Math.max(MIN_SHARE, Math.round(share)));
}

export function useSideShare(root: RefObject<HTMLElement | null>) {
  const [share, setShare] = usePageSlot(SideShare);
  const shareAt = (x: number) => {
    if (root.current === null) return share;
    const box = root.current.getBoundingClientRect();
    return within(((box.right - x) / box.width) * 100);
  };
  return {
    share,
    drag: (x: number) =>
      root.current?.style.setProperty("--side-share", `${shareAt(x)}%`),
    drop: (x: number) => setShare(shareAt(x)),
    step: (direction: number) => setShare(within(share + direction * STEP)),
  };
}
