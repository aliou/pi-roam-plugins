import { IconButton } from "@earendil-works/elanor-react";
import {
  DockToRightIcon,
  useMessages,
  usePageSlot,
} from "@earendil-works/pi-roam/v1/web";
import { TitleBarItem } from "@earendil-works/pi-roam/v1/web/chrome";
import {
  type Pane,
  type PaneId,
  type PaneLayoutProps,
  PaneShown,
} from "@earendil-works/pi-roam/v1/web/layout";
import {
  type CSSProperties,
  type PointerEvent,
  useEffect,
  useRef,
  useState,
} from "react";
import { layoutPlugin } from "../../plugin.ts";
import { useEndRoom } from "../bar/use-end-room.ts";
import { messages } from "../messages.ts";
import { SideSlots } from "../side-items/side-slots.ts";
import startStyles from "../side-items/side-start.module.css";
import { arrange } from "./arrangement.ts";
import { Divider } from "./divider.tsx";
import styles from "./main-and-side.module.css";
import { SideOpen, SideShare } from "./side-slots.ts";
import { SideTabs } from "./side-tabs.tsx";
import { TitleSlot } from "./title-slot.ts";

const CONTROLS =
  "a, button, input, select, textarea, [contenteditable], [role=button], [role=tab], [role=treeitem]";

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

export function MainAndSide(props: PaneLayoutProps) {
  const { panes, tree, focused, onFocus } = props;
  const { t } = useMessages(messages);
  const root = useRef<HTMLDivElement>(null);
  const [wanted, setWanted] = usePageSlot(SideOpen);
  const [openEmpty, setOpenEmpty] = useState<boolean>();
  const [share] = usePageSlot(SideShare);
  const [previous, setPrevious] = useState<PaneId>();
  const [titleSlot, setTitleSlot] = useState<HTMLElement | null>(null);
  const [start, setStart] = useState<HTMLElement | null>(null);
  const [menu, setMenu] = useState<HTMLElement | null>(null);
  const arrangement = arrange(panes, tree, focused, previous);
  const shownId = arrangement?.shown?.pane;
  useEndRoom(root);
  if (shownId !== previous) setPrevious(shownId);
  const focusedView = focused === arrangement?.main.pane ? undefined : focused;
  useOpensForViews(arrangement?.views.length ?? 0, focusedView, setWanted);
  if (arrangement === undefined) return null;
  const { main, views, shown } = arrangement;
  const empty = views.length === 0;
  const open = empty ? openEmpty === true : wanted;
  const slots = { start, menu, open };
  const toggle = () => {
    if (open && focusedView !== undefined) onFocus(main.pane, { by: "press" });
    if (empty) setOpenEmpty(!open);
    else setWanted(!open);
  };
  const press = (pane: PaneId) => (event: PointerEvent) => {
    if (event.button !== 0 || pane === focused) return;
    if (
      event.target instanceof Element &&
      event.target.closest(CONTROLS) !== null
    )
      return;
    onFocus(pane, { by: "press" });
  };
  return (
    <div
      className={styles.root}
      data-ad-layout=""
      data-side={open ? "open" : "closed"}
      ref={root}
      style={{ "--side-share": `${share}%` } as CSSProperties}
    >
      <TitleBarItem id={layoutPlugin.id("toggle-side")}>
        <IconButton
          aria-expanded={open}
          aria-label={open ? t("hideSide") : t("showSide")}
          data-ad-toggle-side=""
          hierarchy="tertiary"
          onClick={toggle}
        >
          <DockToRightIcon className={styles.sideIcon} />
        </IconButton>
      </TitleBarItem>
      <div className={styles.main}>
        <header className={styles.title} data-ad-title="" ref={setTitleSlot} />
        <TitleSlot value={titleSlot}>
          <SideSlots value={slots}>
            <PaneBody
              onPointerDown={press(main.pane)}
              pane={main}
              shown
              visible
            />
          </SideSlots>
        </TitleSlot>
      </div>
      <aside className={styles.side}>
        <Divider root={root} />
        <SideTabs {...props} menu={setMenu} shown={shown} views={views} />
        {shown === undefined && openEmpty !== undefined ? (
          <div className={startStyles.start} ref={setStart} />
        ) : null}
        {views.map((view) =>
          view === shown || view.keepMounted ? (
            <PaneBody
              key={view.pane}
              onPointerDown={press(view.pane)}
              pane={view}
              shown={view === shown}
              visible={open && view === shown}
            />
          ) : null,
        )}
      </aside>
    </div>
  );
}

function PaneBody({
  pane,
  shown,
  visible,
  onPointerDown,
}: {
  readonly pane: Pane;
  readonly shown: boolean;
  readonly visible: boolean;
  readonly onPointerDown: (event: PointerEvent) => void;
}) {
  return (
    <div
      className={styles.view}
      data-pane-body={pane.pane}
      hidden={!shown}
      onPointerDown={onPointerDown}
      tabIndex={-1}
    >
      {pane.header}
      <PaneShown value={visible}>{pane.content}</PaneShown>
    </div>
  );
}
