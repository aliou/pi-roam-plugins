import {
  type Pane,
  type PaneLayoutProps,
  PaneTabBar,
} from "@earendil-works/pi-roam/v1/web/layout";
import type { Ref } from "react";
import { pendingPanes } from "./arrangement.ts";
import { sideTabModels } from "./side-tab-models.ts";
import styles from "./side-tabs.module.css";
import { useSideDrag } from "./use-side-drag.ts";

export function SideTabs({
  tree,
  focused,
  onChange,
  onClose,
  onShow,
  menu,
  views,
  shown,
}: Pick<PaneLayoutProps, "tree" | "focused" | "onChange" | "onClose"> & {
  readonly menu: Ref<HTMLDivElement>;
  readonly views: readonly Pane[];
  readonly shown: Pane | undefined;
  readonly onShow: (pane: Pane["pane"]) => void;
}) {
  const pending = pendingPanes(tree);
  const { drag, insertBefore } = useSideDrag({ tree, views, onChange });
  const tabs = sideTabModels(views, shown, pending);
  return (
    <div className={styles.bar}>
      <PaneTabBar
        actions={{
          show: onShow,
          close: onClose,
          keep: (pane) => onChange({ kind: "keep", pane }),
          drag,
        }}
        band={{
          "data-pane-tabs": "",
          "data-top-band": undefined,
          ref: undefined,
        }}
        end={<div className={styles.menu} ref={menu} />}
        focused={views.some(({ pane }) => pane === focused)}
        insertBefore={insertBefore}
        tabs={tabs}
      />
    </div>
  );
}
