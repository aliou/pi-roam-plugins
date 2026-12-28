import { IconButton } from "@earendil-works/elanor-react";
import { CloseIcon, useMessages } from "@earendil-works/pi-roam/v1/web";
import type {
  Pane,
  PaneId,
  PaneLayoutProps,
} from "@earendil-works/pi-roam/v1/web/layout";
import { type KeyboardEvent, useEffect, useRef } from "react";
import { messages } from "../messages.ts";
import { groupIdOf, pendingPanes } from "./arrangement.ts";
import styles from "./side-tabs.module.css";

const MIDDLE_BUTTON = 1;
const STEPS: Readonly<Record<string, number>> = {
  ArrowLeft: -1,
  ArrowRight: 1,
};

type SideTabsProps = Pick<
  PaneLayoutProps,
  "tree" | "onChange" | "onClose" | "onFocus" | "groupEnd"
> & {
  readonly main: PaneId;
  readonly views: readonly Pane[];
  readonly shown: Pane | undefined;
};

type TabProps = {
  readonly view: Pane;
  readonly active: boolean;
  readonly pending: boolean;
  readonly onShow: () => void;
  readonly onKeep: () => void;
  readonly onClose: () => void;
};

export function SideTabs({
  tree,
  onChange,
  onClose,
  onFocus,
  groupEnd,
  main,
  views,
  shown,
}: SideTabsProps) {
  const { t } = useMessages(messages);
  const pending = pendingPanes(tree);
  const group = groupIdOf(tree, shown?.pane ?? main);
  const show = (pane: PaneId) => {
    onChange({ kind: "activate", pane });
    onFocus(pane, { by: "tab" });
  };
  const step = (event: KeyboardEvent<HTMLElement>) => {
    const by = STEPS[event.key];
    if (by === undefined || shown === undefined) return;
    event.preventDefault();
    const next = views.at((views.indexOf(shown) + by) % views.length);
    if (next === undefined) return;
    show(next.pane);
    event.currentTarget
      .querySelector<HTMLElement>(`[data-ad-tab="${CSS.escape(next.pane)}"]`)
      ?.focus();
  };
  return (
    <div className={styles.bar}>
      <div
        aria-label={t("views")}
        className={styles.tabs}
        onKeyDown={step}
        role="tablist"
      >
        {views.map((view) => (
          <SideTab
            active={view === shown}
            key={view.pane}
            onClose={() => onClose([view.pane])}
            onKeep={() => onChange({ kind: "keep", pane: view.pane })}
            onShow={() => show(view.pane)}
            pending={pending.has(view.pane)}
            view={view}
          />
        ))}
      </div>
      {group === undefined ? null : groupEnd?.(group)}
    </div>
  );
}

function SideTab({ view, active, pending, onShow, onKeep, onClose }: TabProps) {
  const { t } = useMessages(messages);
  const tab = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = tab.current;
    const strip = element?.parentElement;
    if (!active || !element || !strip) return;
    const observer = new ResizeObserver(() =>
      element.scrollIntoView({ block: "nearest", inline: "nearest" }),
    );
    observer.observe(strip);
    return () => observer.disconnect();
  }, [active]);
  return (
    <div
      className={styles.tab}
      data-active={active ? "" : undefined}
      data-pane-tab={view.pane}
      data-pending={pending ? "" : undefined}
      ref={tab}
    >
      <button
        aria-selected={active}
        data-ad-tab={view.pane}
        onAuxClick={(event) => {
          if (event.button === MIDDLE_BUTTON) onClose();
        }}
        onClick={onShow}
        onDoubleClick={onKeep}
        role="tab"
        tabIndex={active ? 0 : -1}
        title={view.title}
        type="button"
      >
        {view.title}
        {view.unseen ? (
          <span aria-label={t("unseen")} className={styles.unseen} role="img" />
        ) : null}
      </button>
      <IconButton
        aria-label={t("closeView", view.title)}
        className={styles.close}
        density="compact"
        hierarchy="tertiary"
        onClick={onClose}
      >
        <CloseIcon />
      </IconButton>
    </div>
  );
}
