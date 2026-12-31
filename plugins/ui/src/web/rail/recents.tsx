import { Button, SideNavigation, Text } from "@earendil-works/elanor-react";
import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import { ErrorLine, useMessages } from "@earendil-works/pi-roam/v1/web";
import type { RailModel } from "@earendil-works/pi-roam/v1/web/coding";
import { messages } from "../../messages.ts";
import { NotReady } from "../components/not-ready.tsx";
import { AppPlaceProbes } from "./app-place-probes.tsx";
import type { AppPlaces } from "./app-places.ts";
import { HostProbes } from "./host-probes.tsx";
import styles from "./rail.module.css";
import { RailSection } from "./rail-section.tsx";
import type { HostGroup } from "./recents-choices.ts";
import { RecentsMenu } from "./recents-menu.tsx";
import { SessionItem } from "./session-item.tsx";
import { useRecents } from "./use-recents.ts";

const DATE_KEYS = {
  older: "older",
  previous7: "previous7",
  today: "today",
  yesterday: "yesterday",
} as const;

const STATE_KEYS = {
  failed: "statusFailed",
  idle: "statusIdle",
  stopped: "statusStopped",
  unread: "statusUnread",
  working: "statusWorking",
} as const;

const NO_GROUPS: readonly HostGroup[] = [
  { kind: "none", key: "none", rows: [] },
];

export function Recents({
  root,
  model,
  pinnedProjects,
  appPlaces,
}: {
  readonly root: WorkspaceId;
  readonly model: RailModel;
  readonly pinnedProjects: ReadonlySet<WorkspaceId>;
  readonly appPlaces: AppPlaces;
}) {
  const { t } = useMessages(messages);
  const titleOf = useGroupTitle();
  const recents = useRecents(root, pinnedProjects, appPlaces.inCoding);
  const ready = recents.kind === "ready" ? recents : undefined;
  const groups =
    ready === undefined || ready.groups.length === 0 ? NO_GROUPS : ready.groups;
  return (
    <>
      {ready === undefined ? null : (
        <>
          <AppPlaceProbes places={ready.places} tell={appPlaces.tell} />
          <HostProbes
            probe={ready.probe}
            workspaces={ready.rows.map(({ workspace }) => workspace)}
          />
        </>
      )}
      {groups.map((group, index) => (
        <RailSection
          action={index === 0 ? <RecentsMenu /> : undefined}
          key={index === 0 ? "first" : group.key}
          name={
            group.kind === "none"
              ? "recents"
              : `recents-${group.kind}-${group.key}`
          }
          title={titleOf(group)}
        >
          {recents.kind === "ready" ? null : <NotReady answer={recents} />}
          {ready?.empty ? (
            <Text className={styles.note}>
              {t(ready.filtered ? "noMatch" : "noRecents")}
            </Text>
          ) : null}
          <SideNavigation.Root>
            <SideNavigation.List>
              {group.rows.map((row) => (
                <SessionItem key={row.workspace} model={model} row={row} />
              ))}
            </SideNavigation.List>
          </SideNavigation.Root>
        </RailSection>
      ))}
      {ready?.more === undefined ? null : (
        <Button
          className={styles.more}
          hierarchy="tertiary"
          onClick={ready.more.load}
          pending={ready.more.pending}
        >
          {t("more")}
        </Button>
      )}
      <ErrorLine text={ready?.error} />
    </>
  );
}

function useGroupTitle() {
  const { t } = useMessages(messages);
  return (group: HostGroup): string => {
    if (group.kind === "none") return t("recents");
    if (group.kind === "machine") return group.name ?? t("unknownHost");
    if (group.kind === "date") return t(DATE_KEYS[group.key]);
    return t(STATE_KEYS[group.key]);
  };
}
