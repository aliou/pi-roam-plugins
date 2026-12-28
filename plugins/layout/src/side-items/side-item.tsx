import { Menu } from "@earendil-works/pi-roam/v1/web";
import { useContext } from "react";
import type { SideItemProps } from "../contract.web.ts";
import { MenuDetail } from "../menu/add-menu.tsx";
import { InSideMenu } from "./side-slots.ts";
import styles from "./side-start.module.css";

export function SideItemView(props: SideItemProps) {
  const inMenu = useContext(InSideMenu);
  return inMenu ? <MenuRow {...props} /> : <StartRow {...props} />;
}

function MenuRow({ icon: Icon, title, detail, onOpen }: SideItemProps) {
  return (
    <Menu.Item data-ad-side-item="" icon={<Icon />} onClick={onOpen}>
      {title} {detail === undefined ? null : <MenuDetail>{detail}</MenuDetail>}
    </Menu.Item>
  );
}

function StartRow({ icon: Icon, title, detail, onOpen }: SideItemProps) {
  return (
    <button
      className={styles.item}
      data-ad-side-item=""
      onClick={onOpen}
      type="button"
    >
      <span aria-hidden="true" className={styles.icon}>
        <Icon />
      </span>
      <span className={styles.name}>{title}</span>
      {detail === undefined ? null : (
        <span className={styles.detail}>{detail}</span>
      )}
    </button>
  );
}
