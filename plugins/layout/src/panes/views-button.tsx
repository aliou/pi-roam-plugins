import { IconButton } from "@earendil-works/elanor-react";
import {
  AddIcon,
  ArrowBackIcon,
  CloseIcon,
  DockToRightIcon,
  Menu,
  useKindIcon,
  useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { TitleBarItem } from "@earendil-works/pi-roam/v1/web/chrome";
import type {
  SessionTab,
  SessionTabs,
} from "@earendil-works/pi-roam/v1/web/coding";
import { layoutPlugin } from "../../plugin.ts";
import { messages } from "../messages.ts";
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

function ViewHeader({
  title,
  onBack,
  onClose,
}: {
  readonly title: string;
  readonly onBack: () => void;
  readonly onClose: () => void;
}) {
  const { t } = useMessages(messages);
  return (
    <header className={styles.header} data-ad-view-header="">
      <IconButton aria-label={t("back")} hierarchy="tertiary" onClick={onBack}>
        <ArrowBackIcon />
      </IconButton>
      <h2>{title}</h2>
      <IconButton
        aria-label={t("closeView", title)}
        hierarchy="tertiary"
        onClick={onClose}
      >
        <CloseIcon />
      </IconButton>
    </header>
  );
}

function ViewsMenu({
  tabs,
  views,
}: {
  readonly tabs: SessionTabs;
  readonly views: readonly SessionTab[];
}) {
  const { t } = useMessages(messages);
  const kindIcon = useKindIcon();
  const things = tabs.things.kind === "ready" ? tabs.things.rows : [];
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
            {views.map(({ pane, title, icon: Icon }) => (
              <Menu.Item
                icon={Icon === undefined ? undefined : <Icon />}
                key={pane}
                onClick={() => tabs.show(pane)}
              >
                {title}
              </Menu.Item>
            ))}
            {views.length === 0 ? null : <Menu.Separator />}
            {tabs.entries.map(({ part, title, icon: Icon }) => (
              <Menu.Item
                icon={<Icon />}
                key={part}
                onClick={() => tabs.open({ kind: "part", part })}
              >
                {title}
              </Menu.Item>
            ))}
            {things.map(({ thing, kind, name }) => {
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
            {tabs.make === undefined ? null : (
              <Menu.Item icon={<AddIcon />} onClick={tabs.make}>
                {t("newThing")}
              </Menu.Item>
            )}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}
