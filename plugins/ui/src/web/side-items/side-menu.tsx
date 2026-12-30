import {
  AddIcon,
  createPortal,
  Menu,
  useMessages,
} from "@earendil-works/pi-roam/v1/web";
import {
  type SessionTabs,
  useSessionTabs,
} from "@earendil-works/pi-roam/v1/web/coding";
import { useContext } from "react";
import type { SessionPlaceProps } from "../../contract.web.ts";
import { messages } from "../../messages.ts";
import { AddMenu } from "../components/add-menu.tsx";
import { MenuRow } from "../components/menu-row.tsx";
import { useSessionViews } from "../views/use-session-views.ts";
import { SideParts } from "./side-parts.tsx";
import { InSideMenu, SideSlots } from "./side-places.ts";
import { VIEW_PARTS } from "./view-items/index.tsx";

export function SideMenu({ session }: SessionPlaceProps) {
  const { menu } = useContext(SideSlots);
  const tabs = useSessionTabs();
  if (menu === null || tabs === undefined) return null;
  return createPortal(<ViewsMenu session={session} tabs={tabs} />, menu);
}

function ViewsMenu({
  session,
  tabs,
}: SessionPlaceProps & { readonly tabs: SessionTabs }) {
  const { t } = useMessages(messages);
  const { views, things, failure } = useSessionViews(tabs);
  const unopened = things.length > 0;
  const { make } = tabs;
  return (
    <AddMenu
      dot={unopened}
      label={t(unopened ? "addViewUnopened" : "addView")}
      name="side"
    >
      <InSideMenu value={true}>
        <SideParts session={session} />
      </InSideMenu>
      {views
        .filter(({ id }) => !VIEW_PARTS.has(id))
        .map(({ id, ...view }) => (
          <MenuRow key={id} {...view} />
        ))}
      {unopened || make !== undefined || failure !== undefined ? (
        <Menu.Separator />
      ) : null}
      {failure === undefined ? null : <Menu.Item disabled>{failure}</Menu.Item>}
      {things.map(({ id, ...thing }) => (
        <MenuRow key={id} {...thing} />
      ))}
      {make === undefined ? null : (
        <MenuRow icon={AddIcon} onOpen={make} title={t("newThing")} />
      )}
    </AddMenu>
  );
}
