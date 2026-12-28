import type { TitleBarViewProps } from "@earendil-works/pi-roam/v1/web/chrome";
import { RailOpenItem } from "@earendil-works/pi-roam/v1/web/coding";
import { layoutPlugin } from "../../../plugin.ts";
import styles from "./title-bar.module.css";

export const SidebarToggleItem = layoutPlugin.id("toggle-sidebar");

export function TitleBar({ BuiltIn, ...bar }: TitleBarViewProps) {
  const { items, account, home } = bar;
  const toggle = items.find(({ id }) => id === SidebarToggleItem);
  const accountInSidebar =
    toggle !== undefined || items.some(({ id }) => id === RailOpenItem);
  return (
    <BuiltIn
      {...bar}
      BuiltIn={BuiltIn}
      account={accountInSidebar ? null : account}
      home={
        toggle === undefined ? (
          home
        ) : (
          <div className={styles.start} data-title-bar-slot="start">
            {toggle.node}
          </div>
        )
      }
      items={items.filter((item) => item !== toggle)}
    />
  );
}
