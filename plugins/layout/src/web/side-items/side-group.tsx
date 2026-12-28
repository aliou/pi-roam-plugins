import { useContext } from "react";
import type { SideGroupProps } from "../../contract.web.ts";
import { AddMenuGroup } from "../components/add-menu.tsx";
import { SideRowGroup } from "../components/side-row.tsx";
import { InSideMenu } from "./side-places.ts";

export function SideGroupView(props: SideGroupProps) {
  const inMenu = useContext(InSideMenu);
  return inMenu ? <AddMenuGroup {...props} /> : <SideRowGroup {...props} />;
}
