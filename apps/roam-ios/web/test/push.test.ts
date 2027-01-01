import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import { it } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { MyDevices, PushSettingsKind } from "@aliou/pi-roam-push/contract";
import {
  BACKGROUND_CONTEXT as context,
  idOf,
  withTicks,
} from "@earendil-works/pi-roam/v1";
import { makeThing, Things } from "@earendil-works/pi-roam/v1/server";
import { owner, testServer } from "@earendil-works/pi-roam/v1/testing";
import { type PushState, watchPush } from "../src/push.ts";

const plugin = fileURLToPath(
  new URL("../../../../plugins/push/", import.meta.url),
);
const device = "installation";
const registration = {
  name: "Phone",
  topic: "test.example",
  environment: "sandbox",
  token: "aa",
  source: "test-source",
} as const;
const preferences = {
  level: "custom",
  events: { done: false, "needs-you": true, blocked: false, stopped: true },
  previews: false,
} as const;

async function eventually(check: () => void | Promise<void>) {
  for (let attempt = 0; ; attempt++) {
    try {
      await check();
      return;
    } catch (error) {
      if (attempt === 99) throw error;
      await delay(25);
    }
  }
}

it("watches this installation and persists changes through the real push plugin", async () => {
  const server = await testServer(
    { plugins: [plugin], leaveOut: ["runner"] },
    context,
  );
  try {
    const principal = await owner(server, context);
    const client = await server.client(principal, context);
    let state: PushState | undefined;
    const push = watchPush(client, device, (value) => {
      state = value;
    });
    const readDevices = () =>
      server.host.root(
        async (ctx) => {
          const held = await ctx.get(MyDevices, {});
          const watch = await held.devices.watch(ctx);
          try {
            return held.devices.value.rows;
          } finally {
            await watch.stop();
          }
        },
        context,
        { principal },
      );
    try {
      await eventually(() =>
        assert.deepEqual(state, {
          served: true,
          configured: false,
          device: null,
        }),
      );
      const unconfiguredTest = await push.test();
      assert.equal(unconfiguredTest, "no-device");
      const { workspace, thing } = await server.host.root(async (ctx) => {
        const things = await ctx.get(Things, {});
        const workspace = await things.pi({}, ctx);
        const { thing } = await makeThing(
          things,
          PushSettingsKind,
          {
            workspace,
            name: "Push",
            input: {},
            by: { kind: "person", person: principal.person },
          },
          ctx,
        );
        return {
          workspace,
          thing: idOf(PushSettingsKind, { thing, kind: PushSettingsKind.name }),
        };
      }, context);
      assert.ok(thing);
      const { privateKey } = generateKeyPairSync("ec", {
        namedCurve: "prime256v1",
        privateKeyEncoding: { type: "pkcs8", format: "pem" },
      });
      await eventually(() =>
        server.host.root(
          async (ctx) => {
            const settings = await ctx.get(PushSettingsKind.contract, {
              workspace,
              thing,
            });
            const edit = withTicks(settings, "edit");
            assert.ok(edit);
            await edit.configure(
              { teamId: "TESTTEAM01", keyId: "TESTKEY001", key: privateKey },
              ctx,
            );
          },
          context,
          { principal },
        ),
      );
      await eventually(() =>
        assert.deepEqual(state, {
          served: true,
          configured: true,
          device: null,
        }),
      );
      const configuredTest = await push.test();
      assert.equal(configuredTest, "no-device");
      await push.register(registration);
      await eventually(() => assert.equal(state?.device?.level, "most"));
      await push.setPreferences(preferences);
      const expected = {
        ...preferences,
        device,
        name: registration.name,
        topic: registration.topic,
        environment: registration.environment,
      };
      await eventually(async () => {
        const rows = await readDevices();
        assert.deepEqual(rows, [expected]);
        assert.deepEqual(state?.device, {
          ...preferences,
          name: registration.name,
        });
      });
      await push.register({
        ...registration,
        name: "Renamed phone",
        token: "bb",
      });
      await eventually(async () => {
        const rows = await readDevices();
        assert.deepEqual(rows, [{ ...expected, name: "Renamed phone" }]);
        assert.deepEqual(state?.device, {
          ...preferences,
          name: "Renamed phone",
        });
      });
      const refresh = push.register({ ...registration, token: "cc" });
      const leave = push.unregister();
      await Promise.all([refresh, leave]);
      await eventually(async () => {
        const rows = await readDevices();
        assert.deepEqual(rows, []);
        assert.equal(state?.device, null);
      });
      await assert.rejects(push.register(registration), {
        message: "Notification registration is closed.",
      });
    } finally {
      push.stop();
      await client.close(context);
    }
  } finally {
    await server.close(context);
  }
});
