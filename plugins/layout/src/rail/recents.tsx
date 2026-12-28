import { Button, SideNavigation, Text } from "@earendil-works/elanor-react";
import { sessionOf, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import {
  ErrorLine,
  NotAvailable,
  useAction,
  useMessages,
  useSelection,
} from "@earendil-works/pi-roam/v1/web";
import type { RailModel, RailRow } from "@earendil-works/pi-roam/v1/web/coding";
import { useMemo } from "react";
import { messages } from "../messages.ts";
import { RecentSessions } from "../selections.ts";
import { HostProbes, type Hosts, runsOn, useHosts } from "./hosts.tsx";
import styles from "./rail.module.css";
import { recentRows } from "./recent-rows.ts";
import { SessionItem } from "./session-item.tsx";

type Group = {
  readonly machine: MachineId | null | undefined;
  readonly rows: readonly RailRow[];
};

function groupsByHost(
  rows: readonly RailRow[],
  hosts: Hosts | undefined,
): readonly Group[] {
  if (hosts?.choice.grouped !== true) return [{ machine: undefined, rows }];
  const groups = Map.groupBy(
    rows,
    ({ workspace }) => hosts.hostOf.get(sessionOf(workspace)) ?? null,
  );
  return [...groups].map(([machine, grouped]) => ({ machine, rows: grouped }));
}

export function Recents({
  root,
  model,
}: {
  readonly root: WorkspaceId;
  readonly model: RailModel;
}) {
  const { t } = useMessages(messages);
  const hosts = useHosts();
  const action = useAction();
  const recents = useSelection(RecentSessions, {
    workspace: root,
    screen: CodingApp,
  });
  const listed = recents.kind === "ready" ? recents.rows : undefined;
  const rows = useMemo(() => recentRows(listed ?? []), [listed]);
  if (recents.kind === "loading") return null;
  if (recents.kind === "unavailable") return <NotAvailable />;
  if (recents.kind === "failed") return <ErrorLine text={recents.error} />;
  const shown = rows.filter(({ workspace }) => runsOn(hosts, workspace));
  const { more, moreAfter } = recents;
  return (
    <>
      <HostProbes workspaces={rows.map(({ workspace }) => workspace)} />
      {shown.length === 0 && !moreAfter ? (
        <Text className={styles.note}>{t("noRecents")}</Text>
      ) : null}
      {groupsByHost(shown, hosts).map(({ machine, rows: grouped }) => (
        <SideNavigation.Root key={machine ?? "none"}>
          {machine === undefined ? null : (
            <h4 className={styles.host}>
              {hosts?.machines.find((row) => row.machine === machine)?.name ??
                t("unknownHost")}
            </h4>
          )}
          <SideNavigation.List>
            {grouped.map((row) => (
              <SessionItem key={row.workspace} model={model} row={row} />
            ))}
          </SideNavigation.List>
        </SideNavigation.Root>
      ))}
      {moreAfter ? (
        <Button
          className={styles.more}
          hierarchy="tertiary"
          onClick={() => action.run(more)}
          pending={action.pending}
        >
          {t("more")}
        </Button>
      ) : null}
      <ErrorLine text={action.error} />
    </>
  );
}
