import {
  bool,
  nul,
  obj,
  type SessionId,
  union,
  type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { usePageSlot } from "@earendil-works/pi-roam/v1/web";
import { useMachines } from "@earendil-works/pi-roam/v1/web/environments";
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
} from "react";
import { layoutWeb } from "../web-plugin.ts";
import type { HostChoice, HostOf, Hosts } from "./hosts.ts";

const Choice = layoutWeb.pageSlot<HostChoice>("hosts", {
  initial: { only: null, grouped: false },
  stored: {
    version: 1,
    schema: obj({ only: union([MachineId, nul()]), grouped: bool() }),
  },
});

export const HostsContext = createContext<Hosts | undefined>(undefined);

export function useHosts(): Hosts | undefined {
  return useContext(HostsContext);
}

export function useHostsIn(root: WorkspaceId): Hosts | undefined {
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
  return useMemo(
    () =>
      rows === undefined || rows.length < 2
        ? undefined
        : { machines: rows, choice, choose, hostOf, tell },
    [rows, choice, choose, hostOf, tell],
  );
}
