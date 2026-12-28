import { SideNavigation, Text } from "@earendil-works/elanor-react";
import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import { useMessages } from "@earendil-works/pi-roam/v1/web";
import {
  type RailModel,
  type RailRow,
  RailRowView,
} from "@earendil-works/pi-roam/v1/web/coding";
import type { CSSProperties } from "react";
import { messages } from "../../messages.ts";
import { NotReady } from "../components/not-ready.tsx";
import { Reveal } from "../components/reveal.tsx";
import { HostProbes } from "./host-probes.tsx";
import { runsOn } from "./hosts.ts";
import styles from "./rail.module.css";
import { SessionItem } from "./session-item.tsx";
import { useHosts } from "./use-hosts.ts";

type PlaceRow = Extract<RailRow, { readonly kind: "workspace" }>;

export function Projects({
  root,
  model,
}: {
  readonly root: WorkspaceId;
  readonly model: RailModel;
}) {
  const { t } = useMessages(messages);
  const answer = model.source.useLevel(root, model.rootPath);
  if (answer.kind !== "ready") return <NotReady answer={answer} />;
  const { places } = model.level(answer.value);
  if (places.length === 0 && answer.value.children !== undefined) {
    return <Text className={styles.note}>{t("noProjects")}</Text>;
  }
  return <Places depth={0} model={model} rows={places} />;
}

function Places({
  rows,
  model,
  depth,
}: {
  readonly rows: readonly RailRow[];
  readonly model: RailModel;
  readonly depth: number;
}) {
  if (rows.length === 0) return null;
  return (
    <SideNavigation.Root>
      <SideNavigation.List>
        {rows.map((row) => (
          <SideNavigation.Item
            data-ad-project={row.workspace}
            key={row.workspace}
          >
            <RailRowView model={model} row={row} />
            {row.kind === "workspace" ? (
              <Opened depth={depth + 1} model={model} row={row} />
            ) : null}
          </SideNavigation.Item>
        ))}
      </SideNavigation.List>
    </SideNavigation.Root>
  );
}

function Opened({
  row,
  model,
  depth,
}: {
  readonly row: PlaceRow;
  readonly model: RailModel;
  readonly depth: number;
}) {
  const opening = model.state.useOpening(row.workspace);
  return (
    <Reveal open={row.presence.kind !== "present" || opening !== "folded"}>
      <div style={{ "--rail-depth": depth } as CSSProperties}>
        <Level depth={depth} model={model} row={row} />
      </div>
    </Reveal>
  );
}

function Level({
  row,
  model,
  depth,
}: {
  readonly row: PlaceRow;
  readonly model: RailModel;
  readonly depth: number;
}) {
  const hosts = useHosts();
  const answer = model.source.useLevel(row.workspace, row.path);
  if (answer.kind !== "ready") return <NotReady answer={answer} />;
  const { sessions, places } = model.level(answer.value);
  const shown = sessions.filter(({ workspace }) => runsOn(hosts, workspace));
  return (
    <>
      <HostProbes workspaces={sessions.map(({ workspace }) => workspace)} />
      {shown.length === 0 ? null : (
        <SideNavigation.Root>
          <SideNavigation.List>
            {shown.map((session) => (
              <SessionItem
                key={session.workspace}
                model={model}
                row={session}
              />
            ))}
          </SideNavigation.List>
        </SideNavigation.Root>
      )}
      <Places depth={depth} model={model} rows={places} />
    </>
  );
}
