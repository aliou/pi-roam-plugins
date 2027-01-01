import {
  arr,
  type Context,
  eq,
  type FacetHost,
  forbidden,
  inArray,
  int,
  invalid,
  json,
  method,
  obj,
  oneOf,
  PersonId,
  type PiRoamPrincipal,
  queries,
  query,
  type Static,
  str,
  uuidv7,
} from "@earendil-works/pi-roam/v1";
import { PersonsRemoved } from "@earendil-works/pi-roam/v1/server";
import { pushPlugin } from "../../plugin.ts";
import {
  Device,
  MyDevices,
  PreferenceFields,
  RegistrationFields,
  Source,
  TestResult,
  Token,
} from "../contract.ts";
import { allowed, payloadOf } from "./decisions.ts";
import { type Payload, Provider } from "./settings.ts";

const Key = { person: PersonId, device: RegistrationFields.device };
const Record = {
  ...Key,
  data: Device,
  token: Token,
  source: Source,
  revision: str(),
};
const StoredDevice = obj(Record);
type StoredDevice = Static<typeof StoredDevice>;
const Devices = pushPlugin.table("devices", {
  version: 1,
  columns: {
    person: PersonId,
    device: str(),
    data: json(Device, { version: 1 }),
    token: str(),
    source: str(),
    revision: str(),
  },
  key: ["person", "device"],
});

const Notice = obj({
  event: oneOf("done", "needs-you", "blocked", "stopped"),
  session: str(),
  request: str(),
  title: str(),
  detail: str(),
  at: int(),
});

export const DevicesStore = pushPlugin.local("devices-store", {
  version: 1,
  params: {},
  members: {
    rows: queries(Device, { ofPerson: obj({ person: PersonId }) }),
    revision: int(),
    persons: method(obj({}), arr(PersonId)),
    register: method(
      obj({
        person: PersonId,
        ...RegistrationFields,
        token: Token,
        source: Source,
      }),
    ),
    setPreferences: method(obj({ ...Key, ...PreferenceFields })),
    unregister: method(obj(Key)),
    test: method(obj(Key), TestResult),
    testPerson: method(obj({ person: PersonId }), TestResult),
    notify: method(obj({ person: PersonId, notice: Notice })),
  },
});

const Defaults = {
  level: "most",
  previews: true,
  events: { done: true, "needs-you": true, blocked: true, stopped: false },
} as const;
const MAX_DEVICES = 32;

const TestPayload = {
  aps: {
    alert: { title: "Roam", body: "Test notification" },
    sound: "default",
    "thread-id": "test",
  },
  roam: { event: "test", session: "" },
};

export function serveDevices(host: FacetHost<PiRoamPrincipal>) {
  host.serve(
    DevicesStore,
    (_params, self) => {
      const table = self.table(Devices);
      const provider = self.get(Provider, {});
      const revision = self.writable(0);
      const ofPerson = ({ person }: { person: PersonId }) =>
        query(Devices)
          .where((row) => eq(row.person, person))
          .orderBy((row) => row.device, "asc");
      const removeRejected = async (row: StoredDevice, ctx: Context) => {
        const { person, device, revision: sent } = row;
        await self.tx(async (tx) => {
          const key = { person, device };
          const current = await tx.get(table, key);
          if (current?.revision === sent) tx.delete(table, key);
        }, ctx);
        revision.set(revision.value + 1);
      };
      const send = async (
        row: StoredDevice,
        payload: Omit<Payload, "roam"> & {
          roam: Omit<Payload["roam"], "source">;
        },
        collapse: string,
        ctx: Context,
      ) => {
        const result = await provider.send(
          {
            device: row.data,
            token: row.token,
            payload: {
              ...payload,
              roam: { ...payload.roam, source: row.source },
            },
            collapse,
          },
          ctx,
        );
        if (result === "rejected") await removeRejected(row, ctx);
        return result;
      };
      const allOf = (person: PersonId, ctx: Context) =>
        self.tx(async (tx) => {
          const rows = [];
          for await (const row of tx.rows(table, ofPerson({ person })))
            rows.push(row);
          return rows;
        }, ctx);
      self.contribute(PersonsRemoved, async (persons, ctx) => {
        await self.tx(
          (tx) => tx.deleteWhere(table, (row) => inArray(row.person, persons)),
          ctx,
        );
        revision.set(revision.value + 1);
      });
      return {
        rows: self.queries(table, { map: ({ data }) => data }, { ofPerson }),
        revision: self.derive([revision], ([value]) => value),
        persons: (_args, ctx) =>
          self.tx(async (tx) => {
            const persons = new Set<PersonId>();
            for await (const row of tx.rows(table, query(Devices)))
              persons.add(row.person);
            return [...persons];
          }, ctx),
        register: async (registration, ctx) => {
          if (!provider.settings.value.hasKey)
            throw forbidden("Push is not configured.");
          await self.tx(async (tx) => {
            const { person, token, source, ...data } = registration;
            const { device } = data;
            const existing = await tx.get(table, { person, device });
            if (!existing) {
              let count = 0;
              for await (const _row of tx.rows(table, ofPerson({ person })))
                count++;
              if (count >= MAX_DEVICES)
                throw invalid("args", "Device limit reached.");
            }
            tx.put(table, {
              person,
              device,
              token,
              source,
              data: { ...Defaults, ...existing?.data, ...data },
              revision: uuidv7(),
            });
          }, ctx);
          revision.set(revision.value + 1);
          return null;
        },
        setPreferences: (change, ctx) =>
          self.tx(async (tx) => {
            const { person, device, ...preferences } = change;
            const current = await tx.get(table, { person, device });
            if (current)
              tx.put(table, {
                ...current,
                data: { ...current.data, ...preferences },
              });
            return null;
          }, ctx),
        unregister: async (key, ctx) => {
          await self.tx((tx) => tx.delete(table, key), ctx);
          revision.set(revision.value + 1);
          return null;
        },
        test: async (key, ctx) => {
          const row = await self.tx((tx) => tx.get(table, key), ctx);
          return row ? send(row, TestPayload, "test", ctx) : "no-device";
        },
        testPerson: async ({ person }, ctx) => {
          const rows = await allOf(person, ctx);
          const results = await Promise.all(
            rows.map((row) => send(row, TestPayload, "test", ctx)),
          );
          return results.includes("sent")
            ? "sent"
            : (results[0] ?? "no-device");
        },
        notify: async ({ person, notice }, ctx) => {
          const rows = await allOf(person, ctx);
          await Promise.all(
            rows
              .filter(({ data }) => allowed(data, notice.event))
              .map((row) =>
                send(
                  row,
                  payloadOf(notice, row.data.previews),
                  notice.request || notice.session,
                  ctx,
                ),
              ),
          );
          return null;
        },
      };
    },
    { untraced: true },
  );

  host.serve(
    MyDevices,
    (_params, principal, self) => {
      if (principal.kind !== "person")
        throw forbidden("Push devices belong to a person.");
      const { person } = principal;
      const store = self.get(DevicesStore, {});
      const provider = self.get(Provider, {});
      return {
        configured: self.derive(
          [provider.settings],
          ([settings]) => settings.hasKey,
        ),
        devices: self.list("devices", [[store.rows.ofPerson, { person }]], {
          first: MAX_DEVICES,
        }).value,
        register: (registration, ctx) =>
          store.register({ ...registration, person }, ctx),
        setPreferences: (change, ctx) =>
          store.setPreferences({ ...change, person }, ctx),
        unregister: (key, ctx) => store.unregister({ ...key, person }, ctx),
        test: (key, ctx) => store.test({ ...key, person }, ctx),
      };
    },
    { untraced: true },
  );
}
