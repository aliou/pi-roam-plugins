import {
  and,
  bool,
  type EpochMs,
  eq,
  type FacetHost,
  gt,
  int,
  json,
  lt,
  method,
  nul,
  obj,
  oneOf,
  PersonId,
  type PiRoamPrincipal,
  str,
  union,
} from "@earendil-works/pi-roam/v1";
import { pushPlugin } from "../../plugin.ts";

const Key = { person: PersonId, key: str() };
const Run = obj({
  run: oneOf("idle", "busy", "failed", "stopped"),
  answeredAt: int<EpochMs>(),
});
const Snapshot = union([Run, nul()]);
const Notified = pushPlugin.table("notified", {
  version: 1,
  columns: {
    ...Key,
    state: json(Snapshot, { version: 1 }),
    raisedAt: int(),
    requestFloor: int(),
  },
  key: ["person", "key"],
});

export const Ledger = pushPlugin.local("ledger", {
  version: 1,
  params: {},
  members: {
    has: method(obj(Key), bool()),
    add: method(obj({ ...Key, raisedAt: int() }), bool()),
    trimRequests: method(obj({ person: PersonId, cutoff: int() }), int()),
    rememberRun: method(obj({ ...Key, state: Run }), Snapshot),
  },
});

export function serveLedger(host: FacetHost<PiRoamPrincipal>) {
  host.serve(Ledger, (_params, self) => {
    const table = self.table(Notified);
    return {
      has: (key, ctx) =>
        self.tx(async (tx) => {
          const row = await tx.get(table, key);
          return row !== undefined;
        }, ctx),
      add: ({ raisedAt, ...key }, ctx) =>
        self.tx(async (tx) => {
          if (raisedAt > 0) {
            const floor = await tx.get(table, {
              person: key.person,
              key: "request-floor",
            });
            if (raisedAt < (floor?.requestFloor ?? 0)) return false;
          }
          const row = await tx.get(table, key);
          if (row) return false;
          tx.put(table, { ...key, state: null, raisedAt, requestFloor: 0 });
          return true;
        }, ctx),
      trimRequests: ({ person, cutoff }, ctx) =>
        self.tx(async (tx) => {
          const key = { person, key: "request-floor" };
          const previous = await tx.get(table, key);
          const requestFloor = Math.max(cutoff, previous?.requestFloor ?? 0);
          if (previous?.requestFloor === requestFloor) return requestFloor;
          tx.deleteWhere(table, (row) =>
            and(
              eq(row.person, person),
              gt(row.raisedAt, 0),
              lt(row.raisedAt, requestFloor),
            ),
          );
          tx.put(table, { ...key, state: null, raisedAt: 0, requestFloor });
          return requestFloor;
        }, ctx),
      rememberRun: ({ state, ...key }, ctx) =>
        self.tx(async (tx) => {
          const row = await tx.get(table, key);
          const previous = row?.state ?? null;
          if (
            previous?.run !== state.run ||
            previous.answeredAt !== state.answeredAt
          )
            tx.put(table, { ...key, state, raisedAt: 0, requestFloor: 0 });
          return previous;
        }, ctx),
    };
  });
}
