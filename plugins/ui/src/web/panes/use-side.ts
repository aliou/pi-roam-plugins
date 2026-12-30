import { usePageSlot } from "@earendil-works/pi-roam/v1/web";
import type {
  PaneId,
  PaneLayoutProps,
} from "@earendil-works/pi-roam/v1/web/layout";
import { useEffect, useRef, useState } from "react";
import { arrange } from "./arrangement.ts";
import { SideOpen } from "./page-slots.ts";

function useOpensForViews(
  count: number,
  focusedView: PaneId | undefined,
  setOpen: (open: boolean) => void,
): void {
  const before = useRef({ count, focusedView });
  useEffect(() => {
    const { count: countBefore, focusedView: focusedBefore } = before.current;
    before.current = { count, focusedView };
    if (
      count > countBefore ||
      (focusedView !== undefined && focusedView !== focusedBefore)
    )
      setOpen(true);
  }, [count, focusedView, setOpen]);
}

export function useSide({
  panes,
  tree,
  focused,
  onFocus,
}: Pick<PaneLayoutProps, "panes" | "tree" | "focused" | "onFocus">) {
  const [wanted, setWanted] = usePageSlot(SideOpen);
  const [openEmpty, setOpenEmpty] = useState<boolean>();
  const [previous, setPrevious] = useState<PaneId>();
  const arrangement = arrange(panes, tree, focused, previous);
  const shown = arrangement?.shown?.pane;
  if (shown !== previous) setPrevious(shown);
  const main = arrangement?.main.pane;
  const views = arrangement?.views.length ?? 0;
  const focusedView = focused === main ? undefined : focused;
  useOpensForViews(views, focusedView, setWanted);
  const empty = views === 0;
  const open = empty ? openEmpty === true : wanted;
  const toggle = () => {
    if (open && focusedView !== undefined && main !== undefined)
      onFocus(main, { by: "press" });
    if (empty) setOpenEmpty(!open);
    else setWanted(!open);
  };
  const showsStart = shown === undefined && openEmpty !== undefined;
  return { arrangement, open, showsStart, toggle };
}
