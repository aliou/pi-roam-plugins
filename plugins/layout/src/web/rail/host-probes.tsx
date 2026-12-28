import {
  type SessionId,
  sessionOf,
  type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { useConversationLocation } from "@earendil-works/pi-roam/v1/web/sessions";
import { useEffect } from "react";
import type { Hosts } from "./hosts.ts";
import { useHosts } from "./use-hosts.ts";

export function HostProbes({
  workspaces,
}: {
  readonly workspaces: readonly WorkspaceId[];
}) {
  const hosts = useHosts();
  if (
    hosts === undefined ||
    (hosts.choice.only === null && !hosts.choice.grouped)
  )
    return null;
  return workspaces.map((workspace) => (
    <HostProbe
      key={workspace}
      session={sessionOf(workspace)}
      tell={hosts.tell}
    />
  ));
}

function HostProbe({
  session,
  tell,
}: {
  readonly session: SessionId;
  readonly tell: Hosts["tell"];
}) {
  const where = useConversationLocation(session, undefined);
  const machine =
    where.kind === "ready" ? (where.chosen?.machine ?? null) : undefined;
  useEffect(() => {
    if (machine !== undefined) tell(session, machine);
  }, [machine, session, tell]);
  return null;
}
