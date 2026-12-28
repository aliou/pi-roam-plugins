import { Menu } from "@earendil-works/pi-roam/v1/web";
import type { ComponentType, ReactNode } from "react";
import { MenuDetail } from "./add-menu.tsx";

export function MenuRow({
  icon: Icon,
  title,
  detail,
  onOpen,
}: {
  readonly icon?: ComponentType;
  readonly title: string;
  readonly detail?: ReactNode;
  readonly onOpen: () => void;
}) {
  return (
    <Menu.Item
      icon={Icon === undefined ? undefined : <Icon />}
      onClick={onOpen}
    >
      {title}
      {detail === undefined ? null : (
        <>
          {" "}
          <MenuDetail>{detail}</MenuDetail>
        </>
      )}
    </Menu.Item>
  );
}
