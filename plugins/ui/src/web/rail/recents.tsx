import { Button, SideNavigation, Text } from "@earendil-works/elanor-react";
import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import { ErrorLine, useMessages } from "@earendil-works/pi-roam/v1/web";
import type { RailModel } from "@earendil-works/pi-roam/v1/web/coding";
import { messages } from "../../messages.ts";
import { NotReady } from "../components/not-ready.tsx";
import { HostProbes } from "./host-probes.tsx";
import styles from "./rail.module.css";
import type { HostGroup } from "./recents-choices.ts";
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

export function Recents({
  root,
  model,
  pinnedProjects,
}: {
  readonly root: WorkspaceId;
  readonly model: RailModel;
  readonly pinnedProjects: ReadonlySet<WorkspaceId>;
}) {
  const { t } = useMessages(messages);
  const recents = useRecents(root, pinnedProjects);
  if (recents.kind !== "ready") return <NotReady answer={recents} />;
  const { rows, probe, groups, empty, filtered, more, error } = recents;
  return (
    <>
      <HostProbes
        probe={probe}
        workspaces={rows.map(({ workspace }) => workspace)}
      />
      {empty ? (
        <Text className={styles.note}>
          {t(filtered ? "noMatch" : "noRecents")}
        </Text>
      ) : null}
      {groups.map((group) => (
        <SideNavigation.Root key={group.key}>
          <Heading group={group} />
          <SideNavigation.List>
            {group.rows.map((row) => (
              <SessionItem key={row.workspace} model={model} row={row} />
            ))}
          </SideNavigation.List>
        </SideNavigation.Root>
      ))}
      {more === undefined ? null : (
        <Button
          className={styles.more}
          hierarchy="tertiary"
          onClick={more.load}
          pending={more.pending}
        >
          {t("more")}
        </Button>
      )}
      <ErrorLine text={error} />
    </>
  );
}

function Heading({ group }: { readonly group: HostGroup }) {
  const { t } = useMessages(messages);
  if (group.kind === "none") return null;
  const text =
    group.kind === "machine"
      ? (group.name ?? t("unknownHost"))
      : group.kind === "date"
        ? t(DATE_KEYS[group.key])
        : t(STATE_KEYS[group.key]);
  return <h4 className={styles.host}>{text}</h4>;
}
