import {
  bool,
  nul,
  obj,
  type SessionId,
  sessionOf,
  union,
  type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { usePageSlot } from "@earendil-works/pi-roam/v1/web";
import { useMachines } from "@earendil-works/pi-roam/v1/web/environments";
import { useConversationLocation } from "@earendil-works/pi-roam/v1/web/sessions";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { layoutWeb } from "../web-plugin.ts";

type HostChoice = {
  readonly only: MachineId | null;
  readonly grouped: boolean;
};
type HostOf = ReadonlyMap<SessionId, MachineId | null>;

export type Hosts = {
  readonly machines: readonly {
    readonly machine: MachineId;
    readonly name: string;
  }[];
  readonly choice: HostChoice;
  readonly choose: (choice: HostChoice) => void;
  readonly hostOf: HostOf;
  readonly tell: (session: SessionId, machine: MachineId | null) => void;
};

const Choice = layoutWeb.pageSlot<HostChoice>("hosts", {
  initial: { only: null, grouped: false },
  stored: {
    version: 1,
    schema: obj({ only: union([MachineId, nul()]), grouped: bool() }),
  },
});

const HostsContext = createContext<Hosts | undefined>(undefined);

export function HostsProvider({
  root,
  children,
}: {
  readonly root: WorkspaceId;
  readonly children: ReactNode;
}) {
  const [choice, choose] = usePageSlot(Choice);
  const held = useMachines(root);
  const [hostOf, setHostOf] = useState<HostOf>(new Map());
  const tell = useCallback(
    (session: SessionId, machine: MachineId | null) =>
      setHostOf((before) =>
        before.get(session) === machine
          ? before
          : new Map(before).set(session, machine),
      ),
    [],
  );
  const rows = held.kind === "ready" ? held.rows : undefined;
  const hosts = useMemo(
    () =>
      rows === undefined || rows.length < 2
        ? undefined
        : { machines: rows, choice, choose, hostOf, tell },
    [rows, choice, choose, hostOf, tell],
  );
  return <HostsContext value={hosts}>{children}</HostsContext>;
}

export function useHosts(): Hosts | undefined {
  return useContext(HostsContext);
}

export function runsOn(
  hosts: Hosts | undefined,
  workspace: WorkspaceId,
): boolean {
  const only = hosts?.choice.only ?? null;
  return only === null || hosts?.hostOf.get(sessionOf(workspace)) === only;
}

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
