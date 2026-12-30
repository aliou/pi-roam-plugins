import type { SessionId } from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";

export type HostOf = ReadonlyMap<SessionId, MachineId | null>;

export type Hosts = {
  readonly machines: readonly {
    readonly machine: MachineId;
    readonly name: string;
  }[];
  readonly hostOf: HostOf;
  readonly tell: (session: SessionId, machine: MachineId | null) => void;
};

export function machineAllows(
  choice: MachineId | null,
  hostOf: HostOf | undefined,
  session: SessionId,
): boolean {
  if (choice === null) return true;
  const machine = hostOf?.get(session);
  return machine === undefined || machine === choice;
}
