import { Button, IconButton, Sidebar } from "@earendil-works/elanor-react";
import {
  createPortal,
  DockToRightIcon,
  HomeIcon,
  homePath,
  InboxIcon,
  SettingsIcon,
  useLinkHref,
  useMe,
  useMessages,
} from "@earendil-works/pi-roam/v1/web";
import {
  MeModalRoute,
  PersonInitial,
  TitleBarItem,
} from "@earendil-works/pi-roam/v1/web/chrome";
import type { RailFootModel } from "@earendil-works/pi-roam/v1/web/coding";
import { useModalRouteHref } from "@earendil-works/pi-roam/v1/web/kit";
import { messages } from "../../messages.ts";
import { SidebarToggleItem } from "../bar/title-bar.tsx";
import styles from "./rail-foot.module.css";
import { useInboxElement } from "./use-inbox-slot.ts";

export function RailFoot({
  model: { frame, inbox, settings },
}: {
  readonly model: RailFootModel;
}) {
  const { t } = useMessages(messages);
  const slot = useInboxElement();
  return (
    <>
      {frame.kind === "sidebar" ? (
        <TitleBarItem id={SidebarToggleItem}>
          <SidebarToggle collapsed={frame.collapsed} />
        </TitleBarItem>
      ) : null}
      <div className={styles.foot} data-coding-rail-foot="">
        <Account />
        <Home />
        {settings === undefined ? null : (
          <IconButton
            aria-label={t("settings")}
            aria-pressed={settings.pressed}
            className={styles.button}
            data-coding-pi-settings={settings.pressed ? "on" : "off"}
            density="compact"
            hierarchy="tertiary"
            onClick={settings.toggle}
            title={t("settings")}
          >
            <SettingsIcon />
          </IconButton>
        )}
      </div>
      {inbox === undefined || slot === null
        ? null
        : createPortal(<InboxRow inbox={inbox} />, slot)}
    </>
  );
}

function InboxRow({
  inbox,
}: {
  readonly inbox: NonNullable<RailFootModel["inbox"]>;
}) {
  return (
    <Button
      aria-label={inbox.label}
      aria-pressed={inbox.pressed}
      className={styles.inbox}
      data-coding-inbox-entry=""
      hierarchy="tertiary"
      iconStart={<InboxIcon />}
      onClick={inbox.toggle}
    >
      {inbox.tip}
      {inbox.waiting ? (
        <span aria-hidden="true" className={styles.waiting} />
      ) : null}
    </Button>
  );
}

function Home() {
  const { t } = useMessages(messages);
  const href = useLinkHref();
  return (
    <a
      aria-label={t("home")}
      className={styles.home}
      data-coding-home=""
      href={href(homePath([]))}
      title={t("home")}
    >
      <HomeIcon />
    </a>
  );
}

function Account() {
  const { t } = useMessages(messages);
  const me = useMe();
  const href = useModalRouteHref();
  if (me?.kind !== "person") return null;
  return (
    <a
      aria-label={t("account", me.name)}
      className={styles.account}
      data-account=""
      href={href(MeModalRoute)}
      title={me.name}
    >
      <PersonInitial name={me.name} size="small" />
    </a>
  );
}

function SidebarToggle({ collapsed }: { readonly collapsed: boolean }) {
  const { t } = useMessages(messages);
  return (
    <Sidebar.Trigger
      aria-expanded={!collapsed}
      aria-label={t(collapsed ? "showSidebar" : "hideSidebar")}
      // biome-ignore lint/a11y/useValidAriaValues: undefined drops Elanor's own pressed state, which aria-expanded replaces
      aria-pressed={undefined}
      className={styles.toggle}
      data-coding-rail-collapse=""
    >
      <DockToRightIcon aria-hidden="true" />
    </Sidebar.Trigger>
  );
}
