import { IconButton } from "@earendil-works/elanor-react";
import { DockToRightIcon, useMessages } from "@earendil-works/pi-roam/v1/web";
import { TitleBarItem } from "@earendil-works/pi-roam/v1/web/chrome";
import {
  useDefaultCommandScope,
  useKeyedCommandScopes,
} from "@earendil-works/pi-roam/v1/web/kit";
import type { PaneLayoutProps } from "@earendil-works/pi-roam/v1/web/layout";
import { type CSSProperties, useRef, useState } from "react";
import { uiPlugin } from "../../../plugin.ts";
import { messages } from "../../messages.ts";
import { useEndRoom } from "../bar/use-end-room.ts";
import { Divider } from "../components/divider.tsx";
import { PaneBody } from "../components/pane-body.tsx";
import { SideSlots } from "../side-items/side-places.ts";
import { SideStartPlace } from "../side-items/side-start.tsx";
import { DebugBoundary } from "./debug-boundary.tsx";
import styles from "./main-and-side.module.css";
import { MAX_SHARE, MIN_SHARE } from "./page-slots.ts";
import { pressToFocus } from "./press-to-focus.ts";
import { useFocusFollows, useSideCommands } from "./side-commands.tsx";
import { SideTabs } from "./side-tabs.tsx";
import { TitleSlot } from "./title-slot.ts";
import { useSide } from "./use-side.ts";
import { useSideShare } from "./use-side-share.ts";

export function MainAndSide(props: PaneLayoutProps) {
  const { t } = useMessages(messages);
  const root = useRef<HTMLDivElement>(null);
  const [titleSlot, setTitleSlot] = useState<HTMLElement | null>(null);
  const [start, setStart] = useState<HTMLElement | null>(null);
  const [menu, setMenu] = useState<HTMLElement | null>(null);
  const { arrangement, open, showsStart, toggle } = useSide(props);
  const { share, drag, drop, step } = useSideShare(root);
  const scopeOf = useKeyedCommandScopes(
    "pane",
    props.panes.map(({ pane }) => pane),
  );
  useDefaultCommandScope(
    props.focused !== undefined &&
      props.panes.some(({ pane }) => pane === props.focused)
      ? scopeOf(props.focused)
      : undefined,
  );
  const { show, close } = useSideCommands(root, props, arrangement, open);
  useFocusFollows(root, props.focused);
  useEndRoom(root);
  if (arrangement === undefined) return null;
  const { main, views, shown } = arrangement;
  const slots = { start, menu, open };
  return (
    <DebugBoundary>
      <div
        className={styles.root}
        data-ad-ui=""
        data-side={open ? "open" : "closed"}
        ref={root}
        style={{ "--side-share": `${share}%` } as CSSProperties}
      >
        <TitleBarItem id={uiPlugin.id("toggle-side")}>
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
          <header
            className={styles.title}
            data-ad-title=""
            ref={setTitleSlot}
          />
          <TitleSlot value={titleSlot}>
            <SideSlots value={slots}>
              <PaneBody
                onPointerDown={pressToFocus(main.pane, props)}
                pane={main}
                scope={scopeOf(main.pane)}
                shown
                visible
              />
            </SideSlots>
          </TitleSlot>
        </div>
        <aside className={styles.side}>
          <Divider
            label={t("resizeSide")}
            max={MAX_SHARE}
            min={MIN_SHARE}
            onDrag={drag}
            onDrop={drop}
            onStep={step}
            value={share}
          />
          <SideTabs
            {...props}
            menu={setMenu}
            onClose={close}
            onShow={show}
            shown={shown}
            views={views}
          />
          {showsStart ? <SideStartPlace ref={setStart} /> : null}
          {views.map((view) =>
            view === shown || view.keepMounted ? (
              <PaneBody
                key={view.pane}
                onPointerDown={pressToFocus(view.pane, props)}
                pane={view}
                scope={scopeOf(view.pane)}
                shown={view === shown}
                visible={open && view === shown}
              />
            ) : null,
          )}
        </aside>
      </div>
    </DebugBoundary>
  );
}
