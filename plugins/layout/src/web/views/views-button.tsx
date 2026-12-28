import { IconButton } from "@earendil-works/elanor-react";
import {
  AddIcon,
  DockToRightIcon,
  Menu,
  useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { TitleBarItem } from "@earendil-works/pi-roam/v1/web/chrome";
import type {
  SessionTab,
  SessionTabs,
} from "@earendil-works/pi-roam/v1/web/coding";
import { layoutPlugin } from "../../../plugin.ts";
import { messages } from "../../messages.ts";
import { MenuRow } from "../components/menu-row.tsx";
import { ViewHeader } from "../components/view-header.tsx";
import { useSessionViews } from "./use-session-views.ts";
import styles from "./views-button.module.css";

export function ViewsButton({ tabs }: { readonly tabs: SessionTabs }) {
  const [chat, ...views] = tabs.views;
  const shown = views.find((view) => view.shown);
  return (
    <>
      <TitleBarItem id={layoutPlugin.id("views")}>
        <ViewsMenu tabs={tabs} views={views} />
      </TitleBarItem>
      {chat === undefined || shown === undefined ? null : (
        <ViewHeader
          onBack={() => tabs.show(chat.pane)}
          onClose={() => tabs.close([shown.pane])}
          title={shown.title}
        />
      )}
    </>
  );
}

function ViewsMenu({
  tabs,
  views: opened,
}: {
  readonly tabs: SessionTabs;
  readonly views: readonly SessionTab[];
}) {
  const { t } = useMessages(messages);
  const { views, things } = useSessionViews(tabs);
  return (
    <Menu.Root>
      <Menu.Trigger
        render={
          <IconButton
            aria-label={t("views")}
            data-ad-views=""
            hierarchy="tertiary"
          />
        }
      >
        <DockToRightIcon className={styles.icon} />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner align="end" sideOffset={4}>
          <Menu.Popup>
            {opened.map(({ pane, title, icon }) => (
              <MenuRow
                icon={icon}
                key={pane}
                onOpen={() => tabs.show(pane)}
                title={title}
              />
            ))}
            {opened.length === 0 ? null : <Menu.Separator />}
            {[...views, ...things].map(({ id, ...view }) => (
              <MenuRow key={id} {...view} />
            ))}
            {tabs.make === undefined ? null : (
              <MenuRow
                icon={AddIcon}
                onOpen={tabs.make}
                title={t("newThing")}
              />
            )}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}
