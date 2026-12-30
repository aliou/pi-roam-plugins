import { sessionOf } from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import type { RailRow } from "@earendil-works/pi-roam/v1/web/coding";
import {
  markOf,
  type RowStatus,
} from "@earendil-works/pi-roam/v1/web/sessions";
import { type Hosts, machineAllows } from "./hosts.ts";

export type StatusChoice =
  "all" | "failed" | "idle" | "stopped" | "unread" | "working";

export type SessionState = Exclude<StatusChoice, "all">;

export type ActivityChoice = "all" | "day1" | "day3" | "day7";

export type GroupChoice = "none" | "date" | "machine" | "state";

export type SortChoice = "madeAt" | "name" | "touchedAt";

export type RecentsChoices = {
  readonly status: StatusChoice;
  readonly activity: ActivityChoice;
  readonly machine: MachineId | null;
  readonly groupBy: GroupChoice;
  readonly sortBy: SortChoice;
};

export const DEFAULT_CHOICES: RecentsChoices = {
  status: "all",
  activity: "all",
  machine: null,
  groupBy: "none",
  sortBy: "touchedAt",
};

const DAY_MS = 24 * 60 * 60 * 1000;

export type DateKey = "older" | "previous7" | "today" | "yesterday";

export type StateKey = "failed" | "idle" | "stopped" | "unread" | "working";

const DATE_ORDER: readonly DateKey[] = [
  "today",
  "yesterday",
  "previous7",
  "older",
];

const STATE_ORDER: readonly StateKey[] = [
  "working",
  "failed",
  "stopped",
  "unread",
  "idle",
];

export type HostGroup =
  | {
      readonly kind: "none";
      readonly key: "none";
      readonly name?: undefined;
      readonly rows: readonly RailRow[];
    }
  | {
      readonly kind: "date";
      readonly key: DateKey;
      readonly name?: undefined;
      readonly rows: readonly RailRow[];
    }
  | {
      readonly kind: "state";
      readonly key: StateKey;
      readonly name?: undefined;
      readonly rows: readonly RailRow[];
    }
  | {
      readonly kind: "machine";
      readonly key: MachineId | "none";
      readonly name: string | undefined;
      readonly rows: readonly RailRow[];
    };

export function sessionStatus(row: RowStatus): SessionState {
  if (row.summary?.run === "stopped") return "stopped";
  if (row.summary?.reason === "aborted") return "stopped";
  return markOf(row);
}

export function stateOf(row: RailRow): SessionState {
  return row.kind === "workspace" && row.presence.kind === "present"
    ? sessionStatus(row.presence)
    : "idle";
}

export function activityFloor(
  choice: Exclude<ActivityChoice, "all">,
  now: number,
): number {
  const days = choice === "day1" ? 1 : choice === "day3" ? 3 : 7;
  return now - days * DAY_MS;
}

export function dateKeyOf(touchedAt: number, now: number): DateKey {
  const start = startOfDay(now);
  if (touchedAt >= start) return "today";
  if (touchedAt >= start - DAY_MS) return "yesterday";
  if (touchedAt >= start - 8 * DAY_MS) return "previous7";
  return "older";
}

function startOfDay(ms: number): number {
  const date = new Date(ms);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

export function matches(
  row: RailRow,
  choices: RecentsChoices,
  hosts: Hosts | undefined,
  now: number,
): boolean {
  if (choices.status !== "all" && stateOf(row) !== choices.status) return false;
  if (
    choices.activity !== "all" &&
    !(
      row.kind === "workspace" &&
      row.presence.kind === "present" &&
      row.presence.touchedAt >= activityFloor(choices.activity, now)
    )
  ) {
    return false;
  }
  return machineAllows(
    choices.machine,
    hosts?.hostOf,
    sessionOf(row.workspace),
  );
}

export function effectiveChoices(
  choices: RecentsChoices,
  machines: readonly { readonly machine: MachineId }[],
): RecentsChoices {
  const known = machines.some(({ machine }) => machine === choices.machine);
  return {
    ...choices,
    machine: known ? choices.machine : null,
    groupBy:
      choices.groupBy === "machine" && machines.length < 2
        ? "none"
        : choices.groupBy,
  };
}

export function filterActive(choices: RecentsChoices): boolean {
  return (
    choices.status !== "all" ||
    choices.activity !== "all" ||
    choices.machine !== null
  );
}

export function groupRecents(
  rows: readonly RailRow[],
  choices: RecentsChoices,
  hosts: Hosts | undefined,
  now: number,
): readonly HostGroup[] {
  switch (choices.groupBy) {
    case "date":
      return groupsOf(rows, DATE_ORDER, (row) =>
        dateKeyOf(touchedAtOf(row, now), now),
      ).map(({ key, rows: grouped }) => ({
        kind: "date" as const,
        key,
        rows: grouped,
      }));
    case "state":
      return groupsOf(rows, STATE_ORDER, stateOf).map(
        ({ key, rows: grouped }) => ({
          kind: "state" as const,
          key,
          rows: grouped,
        }),
      );
    case "machine":
      return machineGroups(rows, hosts);
    default:
      return [{ kind: "none", key: "none", rows }];
  }
}

function touchedAtOf(row: RailRow, now: number): number {
  return row.kind === "workspace" && row.presence.kind === "present"
    ? row.presence.touchedAt
    : now;
}

function groupsOf<Key extends string>(
  rows: readonly RailRow[],
  order: readonly Key[],
  keyOf: (row: RailRow) => Key,
): { readonly key: Key; readonly rows: readonly RailRow[] }[] {
  const byKey = new Map<Key, RailRow[]>();
  for (const row of rows) {
    const key = keyOf(row);
    const grouped = byKey.get(key);
    if (grouped === undefined) byKey.set(key, [row]);
    else grouped.push(row);
  }
  return order.flatMap((key) => {
    const grouped = byKey.get(key);
    return grouped === undefined ? [] : [{ key, rows: grouped }];
  });
}

function machineGroups(
  rows: readonly RailRow[],
  hosts: Hosts | undefined,
): readonly HostGroup[] {
  const hostOf = hosts?.hostOf ?? new Map();
  const byKey = new Map<MachineId | "none", RailRow[]>();
  for (const row of rows) {
    const key = hostOf.get(sessionOf(row.workspace)) ?? "none";
    const grouped = byKey.get(key);
    if (grouped === undefined) byKey.set(key, [row]);
    else grouped.push(row);
  }
  const groups: HostGroup[] = [];
  const named = new Set<MachineId>();
  for (const { machine, name } of hosts?.machines ?? []) {
    const grouped = byKey.get(machine);
    if (grouped === undefined) continue;
    named.add(machine);
    groups.push({ kind: "machine", key: machine, name, rows: grouped });
  }
  for (const [key, grouped] of byKey) {
    if (key === "none" || named.has(key)) continue;
    groups.push({ kind: "machine", key, name: undefined, rows: grouped });
  }
  const unknown = byKey.get("none");
  if (unknown !== undefined) {
    groups.push({
      kind: "machine",
      key: "none",
      name: undefined,
      rows: unknown,
    });
  }
  return groups;
}
