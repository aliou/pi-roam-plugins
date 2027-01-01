import assert from "node:assert/strict";
import { test } from "node:test";
import {
  BACKGROUND_CONTEXT as context,
  until,
} from "@earendil-works/pi-roam/v1";
import { CredentialSignIn } from "@earendil-works/pi-roam/v1/auth";
import { CompatibleKind } from "@earendil-works/pi-roam/v1/providers";
import { FileVaultKind } from "@earendil-works/pi-roam/v1/secrets";
import { OneThing } from "@earendil-works/pi-roam/v1/server";
import {
  ids,
  owner,
  person,
  TEST_MODEL_PROVIDER,
  testModelProvider,
  testServer,
  thingsStore,
  within,
} from "@earendil-works/pi-roam/v1/testing";
import {
  readProviderSettings,
  removeProvider,
  submitProviderKey,
  writeDefaultModel,
} from "../src/provider-settings.ts";

test("provider keys are sent to Roam and not returned in settings or failures", async () => {
  const server = await testServer({ bases: "installed" }, context);
  try {
    const vault = await server.host.get(
      OneThing,
      { kind: FileVaultKind.name },
      context,
    );
    try {
      await until(
        vault.thing,
        (thing) => thing !== "",
        within("the file vault", context),
      );
    } finally {
      vault.release();
    }
    const identity = await owner(server, context);
    const client = await server.client(identity, context);
    const sign = await client.get(CredentialSignIn, {}, context);
    const watch = await sign.attempt.watch(context);
    const events: string[] = [];
    watch.start(async () => {
      events.push(JSON.stringify(watch.value));
    });
    try {
      const key = "made-up-test-key";
      const type = CompatibleKind.name;
      const before = await readProviderSettings(client, context);
      assert.ok(before.types.some((item) => item.id === type && item.key));
      const accepted = await submitProviderKey(
        client,
        type,
        "",
        key,
        "Test endpoint",
        "openai-completions",
        "https://example.invalid",
        context,
      );
      assert.equal(accepted, true);
      const settings = await readProviderSettings(client, context);
      const provider = settings.providers.find(
        (item) => item.name === "Test endpoint",
      );
      assert.ok(provider);
      assert.equal(provider.status, "Signed in");
      assert.equal(provider.key, true);
      const signedInAgain = await submitProviderKey(
        client,
        type,
        provider.id,
        key,
        provider.name,
        "",
        "",
        context,
      );
      assert.equal(signedInAgain, true);
      const invalid = await submitProviderKey(
        client,
        type,
        "",
        key,
        "Invalid endpoint",
        "openai-completions",
        `file:///${key}`,
        context,
      );
      assert.equal(invalid, false);
      assert.equal(
        JSON.stringify({ settings, accepted, invalid }).includes(key),
        false,
      );
      assert.ok(events.length);
      assert.equal(
        events.some((event) => event.includes(key)),
        false,
      );

      const store = await thingsStore(server.host, context);
      const identity = await person(
        server,
        { name: "Reader", in: [store.pi], role: "viewer" },
        context,
      );
      const reader = await server.client(identity, context);
      try {
        const readerSettings = await readProviderSettings(reader, context);
        assert.deepEqual(readerSettings.types, []);
        assert.equal(readerSettings.canChoose, false);
        const denied = await submitProviderKey(
          reader,
          type,
          "",
          key,
          "Denied endpoint",
          "openai-completions",
          "https://example.invalid",
          context,
        );
        assert.equal(denied, false);
        await assert.rejects(
          removeProvider(reader, provider.id, context),
          /can’t remove/,
        );
      } finally {
        await reader.close(context);
      }

      await removeProvider(client, provider.id, context);
      const after = await readProviderSettings(client, context);
      const remaining = after.providers.find(
        (item) => item.id === provider.id || item.name === "Denied endpoint",
      );
      assert.equal(remaining, undefined);
    } finally {
      await watch.stop();
      sign.release();
      await client.close(context);
    }
  } finally {
    await server.close(context);
  }
});

test("the Pi default can use a model from a plugin provider", async () => {
  const server = await testServer(
    { bases: "installed", plugins: [TEST_MODEL_PROVIDER] },
    context,
  );
  try {
    const identity = await owner(server, context);
    const store = await thingsStore(server.host, context);
    const provider = await testModelProvider(
      server,
      { by: identity, workspace: store.pi, name: "Test gateway" },
      context,
    );
    const client = await server.client(identity, context);
    try {
      const choice = { provider, model: ids.model("faux-1"), thinking: "off" };
      await writeDefaultModel(client, JSON.stringify(choice), context);
      const state = await readProviderSettings(client, context);
      assert.deepEqual(state.model, choice);
      const gateway = state.providers.find((entry) => entry.id === provider);
      assert.equal(gateway?.name, "Test gateway");
      assert.equal(gateway.remove, false);
      assert.equal(gateway.key, false);
    } finally {
      await client.close(context);
    }
  } finally {
    await server.close(context);
  }
});
