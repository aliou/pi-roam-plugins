import { useContext } from "react";
import type { SideItemProps } from "../../contract.web.ts";
import { MenuRow } from "../components/menu-row.tsx";
import { SideRow } from "../components/side-row.tsx";
import { InSideMenu } from "./side-places.ts";

export function SideItemView(props: SideItemProps) {
  const inMenu = useContext(InSideMenu);
  return inMenu ? <MenuRow {...props} /> : <SideRow {...props} />;
}
