import { Button, SideNavigation, Text } from "@earendil-works/elanor-react";
import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import { ErrorLine, useMessages } from "@earendil-works/pi-roam/v1/web";
import type { RailModel } from "@earendil-works/pi-roam/v1/web/coding";
import { messages } from "../../messages.ts";
import { NotReady } from "../components/not-ready.tsx";
import { HostProbes } from "./host-probes.tsx";
import styles from "./rail.module.css";
import { SessionItem } from "./session-item.tsx";
import { useRecents } from "./use-recents.ts";

export function Recents({
  root,
  model,
}: {
  readonly root: WorkspaceId;
  readonly model: RailModel;
}) {
  const { t } = useMessages(messages);
  const recents = useRecents(root);
  if (recents.kind !== "ready") return <NotReady answer={recents} />;
  const { workspaces, groups, empty, more, error } = recents;
  return (
    <>
      <HostProbes workspaces={workspaces} />
      {empty ? <Text className={styles.note}>{t("noRecents")}</Text> : null}
      {groups.map(({ key, host, rows }) => (
        <SideNavigation.Root key={key}>
          {host === undefined ? null : (
            <h4 className={styles.host}>{host.name ?? t("unknownHost")}</h4>
          )}
          <SideNavigation.List>
            {rows.map((row) => (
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
