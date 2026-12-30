import {
  type SessionId,
  sessionOf,
  type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import type { RailRow } from "@earendil-works/pi-roam/v1/web/coding";

export type HostChoice = {
  readonly only: MachineId | null;
  readonly grouped: boolean;
};
export type HostOf = ReadonlyMap<SessionId, MachineId | null>;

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

export function runsOn(
  hosts: Hosts | undefined,
  workspace: WorkspaceId,
): boolean {
  const only = hosts?.choice.only ?? null;
  return only === null || hosts?.hostOf.get(sessionOf(workspace)) === only;
}

export type HostGroup = {
  readonly key: string;
  readonly host: { readonly name: string | undefined } | undefined;
  readonly rows: readonly RailRow[];
};

export function groupsByHost(
  rows: readonly RailRow[],
  hosts: Hosts | undefined,
): readonly HostGroup[] {
  if (hosts?.choice.grouped !== true)
    return [{ key: "none", host: undefined, rows }];
  const groups = Map.groupBy(
    rows,
    ({ workspace }) => hosts.hostOf.get(sessionOf(workspace)) ?? null,
  );
  return [...groups].map(([machine, grouped]) => ({
    key: machine ?? "none",
    host: { name: hosts.machines.find((row) => row.machine === machine)?.name },
    rows: grouped,
  }));
}
