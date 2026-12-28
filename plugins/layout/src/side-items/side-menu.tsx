import {
  AddIcon,
  createPortal,
  Menu,
  useKindIcon,
  useMessages,
} from "@earendil-works/pi-roam/v1/web";
import {
  type SessionTabs,
  useSessionTabs,
} from "@earendil-works/pi-roam/v1/web/coding";
import { useContext } from "react";
import type { SessionPlaceProps } from "../contract.web.ts";
import { AddMenu } from "../menu/add-menu.tsx";
import { messages } from "../messages.ts";
import { SideParts } from "./side-parts.tsx";
import { InSideMenu, SideSlots } from "./side-slots.ts";
import { VIEW_PARTS } from "./view-items/index.tsx";

export function SideMenu({ session }: SessionPlaceProps) {
  const { t } = useMessages(messages);
  const { menu } = useContext(SideSlots);
  const tabs = useSessionTabs();
  if (menu === null || tabs === undefined) return null;
  const unopened = tabs.things.kind === "ready" && tabs.things.rows.length > 0;
  return createPortal(
    <AddMenu
      dot={unopened}
      label={t(unopened ? "addViewUnopened" : "addView")}
      name="side"
    >
      <InSideMenu value={true}>
        <SideParts session={session} />
      </InSideMenu>
      <OtherViews tabs={tabs} />
      <Things tabs={tabs} />
    </AddMenu>,
    menu,
  );
}

function OtherViews({ tabs }: { readonly tabs: SessionTabs }) {
  return tabs.entries
    .filter(({ part }) => !VIEW_PARTS.has(part))
    .map(({ part, title, icon: Icon }) => (
      <Menu.Item
        icon={<Icon />}
        key={part}
        onClick={() => tabs.open({ kind: "part", part })}
      >
        {title}
      </Menu.Item>
    ));
}

function Things({ tabs }: { readonly tabs: SessionTabs }) {
  const { t } = useMessages(messages);
  const kindIcon = useKindIcon();
  const { things, make } = tabs;
  const rows = things.kind === "ready" ? things.rows : [];
  if (rows.length === 0 && make === undefined && things.kind !== "failed")
    return null;
  return (
    <>
      <Menu.Separator />
      {things.kind === "failed" ? (
        <Menu.Item disabled>{things.error}</Menu.Item>
      ) : null}
      {rows.map(({ thing, kind, name }) => {
        const Icon = kindIcon(kind);
        return (
          <Menu.Item
            icon={<Icon />}
            key={thing}
            onClick={() => tabs.open({ kind: "thing", thing })}
          >
            {name}
          </Menu.Item>
        );
      })}
      {make === undefined ? null : (
        <Menu.Item icon={<AddIcon />} onClick={make}>
          {t("newThing")}
        </Menu.Item>
      )}
    </>
  );
}
