import type { SessionId, WorkspaceId } from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { useMachines } from "@earendil-works/pi-roam/v1/web/environments";
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
} from "react";
import type { HostOf, Hosts } from "./hosts.ts";

export const HostsContext = createContext<Hosts | undefined>(undefined);

export function useHosts(): Hosts | undefined {
  return useContext(HostsContext);
}

export function useHostsIn(root: WorkspaceId): Hosts | undefined {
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
  return useMemo(
    () =>
      rows === undefined || rows.length < 2
        ? undefined
        : { machines: rows, hostOf, tell },
    [rows, hostOf, tell],
  );
}
