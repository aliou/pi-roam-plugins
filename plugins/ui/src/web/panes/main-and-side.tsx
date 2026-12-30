import { IconButton } from "@earendil-works/elanor-react";
import {
  DockToRightIcon,
  useMessages,
  useNarrowViewport,
} from "@earendil-works/pi-roam/v1/web";
import { TitleBarItem } from "@earendil-works/pi-roam/v1/web/chrome";
import type { PaneLayoutProps } from "@earendil-works/pi-roam/v1/web/layout";
import { type CSSProperties, useLayoutEffect, useRef, useState } from "react";
import { uiPlugin } from "../../../plugin.ts";
import { messages } from "../../messages.ts";
import { WideSide } from "../../wide.web.ts";
import { useEndRoom } from "../bar/use-end-room.ts";
import { Divider } from "../components/divider.tsx";
import { PaneBody } from "../components/pane-body.tsx";
import { SideSlots } from "../side-items/side-places.ts";
import { SideStartPlace } from "../side-items/side-start.tsx";
import styles from "./main-and-side.module.css";
import { MAX_SHARE, MIN_SHARE } from "./page-slots.ts";
import { pressToFocus } from "./press-to-focus.ts";
import { SideTabs } from "./side-tabs.tsx";
import { TitleSlot } from "./title-slot.ts";
import { useSide } from "./use-side.ts";
import { useSideShare } from "./use-side-share.ts";

export function MainAndSide(props: PaneLayoutProps) {
  const { t } = useMessages(messages);
  const root = useRef<HTMLDivElement>(null);
  const chat = useRef<HTMLDivElement>(null);
  const side = useRef<HTMLElement>(null);
  const lastChatFocus = useRef<HTMLElement | null>(null);
  const returnToChat = useRef(false);
  const restoreChatFocus = useRef(false);
  const [titleSlot, setTitleSlot] = useState<HTMLElement | null>(null);
  const [start, setStart] = useState<HTMLElement | null>(null);
  const [menu, setMenu] = useState<HTMLElement | null>(null);
  const { arrangement, open, showsStart, toggle } = useSide(props);
  const narrow = useNarrowViewport();
  const active = open && !narrow ? arrangement?.shown?.pane : undefined;
  const {
    share,
    manual,
    drag,
    drop,
    cancel,
    step,
    expanded,
    toggleExpanded,
    requestWide,
  } = useSideShare(root, side, active, open);
  useEndRoom(root);
  useLayoutEffect(() => {
    if (expanded) return;
    returnToChat.current = false;
    if (!restoreChatFocus.current) return;
    restoreChatFocus.current = false;
    const body = chat.current?.querySelector<HTMLElement>(
      ":scope > [data-pane-body]",
    );
    const target = lastChatFocus.current;
    if (target !== null && body?.contains(target))
      target.focus({ preventScroll: true });
    if (!body?.contains(body.ownerDocument.activeElement))
      body?.focus({ preventScroll: true });
  }, [expanded]);
  if (arrangement === undefined) return null;
  const { main, views, shown } = arrangement;
  const slots = { start, menu, open };
  const expansionLabel = expanded ? t("showChat") : t("expandSide");
  const changeExpansion = () => {
    if (active === undefined) return;
    if (expanded) {
      if (returnToChat.current && props.focused === active) {
        restoreChatFocus.current = true;
        props.onFocus(main.pane, { by: "press" });
      }
    } else {
      const focused = chat.current?.ownerDocument.activeElement;
      returnToChat.current =
        props.focused === main.pane ||
        chat.current?.contains(focused ?? null) === true;
      side.current
        ?.querySelector<HTMLElement>(
          `:scope > [data-pane-body="${CSS.escape(active)}"]`,
        )
        ?.focus({ preventScroll: true });
      if (props.focused !== active) props.onFocus(active, { by: "press" });
    }
    toggleExpanded();
  };
  return (
    <div
      className={styles.root}
      data-ad-ui=""
      data-side-expanded={expanded ? "" : undefined}
      data-side-manual={manual ? "" : undefined}
      data-side={open ? "open" : "closed"}
      ref={root}
      style={{ "--ad-side-target-share": share } as CSSProperties}
    >
      {active !== undefined ? (
        <TitleBarItem id={uiPlugin.id("expand-side")}>
          <IconButton
            aria-label={expansionLabel}
            className={styles.sideControl}
            hierarchy="tertiary"
            onClick={changeExpansion}
            title={expansionLabel}
          >
            <svg aria-hidden="true" viewBox="0 0 24 24">
              <path
                d={
                  expanded
                    ? "M20 4l-6 6m0-6v6h6M4 20l6-6m0 6v-6H4"
                    : "M14 4h6v6m0-6-6 6M10 20H4v-6m0 6 6-6"
                }
                fill="none"
                stroke="currentColor"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="1.75"
              />
            </svg>
          </IconButton>
        </TitleBarItem>
      ) : null}
      <TitleBarItem id={uiPlugin.id("toggle-side")}>
        <IconButton
          aria-expanded={open}
          aria-label={open ? t("hideSide") : t("showSide")}
          className={styles.sideControl}
          data-ad-toggle-side=""
          hierarchy="tertiary"
          onClick={toggle}
        >
          <DockToRightIcon className={styles.sideIcon} />
        </IconButton>
      </TitleBarItem>
      <div className={styles.mainClip} inert={expanded}>
        <div
          className={styles.main}
          onFocusCapture={(event) => {
            if (event.target instanceof HTMLElement)
              lastChatFocus.current = event.target;
          }}
          ref={chat}
        >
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
                shown
                visible={!expanded}
              />
            </SideSlots>
          </TitleSlot>
        </div>
      </div>
      <aside className={styles.side} ref={side}>
        {expanded ? null : (
          <Divider
            label={t("resizeSide")}
            max={MAX_SHARE}
            min={MIN_SHARE}
            onCancel={cancel}
            onDrag={drag}
            onDrop={drop}
            onStep={step}
            value={share}
          />
        )}
        <SideTabs {...props} menu={setMenu} shown={shown} views={views} />
        {showsStart ? <SideStartPlace ref={setStart} /> : null}
        {views.map((view) =>
          view === shown || view.keepMounted ? (
            <WideSide.Provider
              key={view.pane}
              value={view.pane === active ? requestWide : undefined}
            >
              <PaneBody
                onPointerDown={pressToFocus(view.pane, props)}
                pane={view}
                shown={view === shown}
                visible={open && view === shown}
              />
            </WideSide.Provider>
          ) : null,
        )}
      </aside>
    </div>
  );
}
