import { useMessages } from "@earendil-works/pi-roam/v1/web";
import type { PaneLayoutProps } from "@earendil-works/pi-roam/v1/web/layout";
import type { Ref } from "react";
import { messages } from "../../messages.ts";
import { SideTab } from "../components/side-tab.tsx";
import { pendingPanes } from "./arrangement.ts";
import styles from "./side-tabs.module.css";
import { type SideTabsModel, useSideTabs } from "./use-side-tabs.ts";

export function SideTabs({
  tree,
  onClose,
  menu,
  ...model
}: SideTabsModel &
  Pick<PaneLayoutProps, "tree" | "onClose"> & {
    readonly menu: Ref<HTMLDivElement>;
  }) {
  const { t } = useMessages(messages);
  const { show, step } = useSideTabs(model);
  const { views, shown, onChange } = model;
  const pending = pendingPanes(tree);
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
      <div className={styles.menu} ref={menu} />
    </div>
  );
}
