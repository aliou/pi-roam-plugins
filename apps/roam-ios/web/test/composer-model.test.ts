import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { it } from "node:test";
import {
  BACKGROUND_CONTEXT as context,
  idOf,
  PI_WORKSPACE,
  ThingsList,
  until,
  Workspace,
  withTicks,
} from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { ServerRuntime } from "@earendil-works/pi-roam/v1/server";
import {
  ConversationChoice,
  ROOT_MAIN,
  SessionDefaultsKind,
} from "@earendil-works/pi-roam/v1/sessions";
import {
  ids,
  owner,
  TEST_MODEL_PROVIDER,
  testHarness,
  testModelProvider,
  testServer,
  thingsStore,
} from "@earendil-works/pi-roam/v1/testing";
import { fauxAssistantMessage } from "@earendil-works/pi-roam/v1/worker";
import { JSDOM } from "jsdom";
import {
  type ComposerModel,
  contextUsed,
  shortModelName,
  usageLabel,
  watchComposerModel,
} from "../src/composer-model.ts";
import { setConversationModel } from "../src/model-choice.ts";
import {
  type ModelCatalog,
  pickerSources,
  watchModels,
} from "../src/models.ts";
import { makeSession } from "../src/project-overview.ts";

it("groups gateway models by origin without treating ID modifiers as origins", () => {
  const raw = "fast:hf:moonshotai/Kimi-K3.1-Pro";
  const gateway = (id: string, name: string, entries: [string, string][]) => ({
    id,
    name,
    issue: null,
    models: entries.map(([model, label]) => ({
      provider: id,
      model,
      name: label,
      source: name,
      thinkingLevels: [],
    })),
  });
  const aperture = gateway("a", "Aperture", [
    ["neuralwatt/kimi-k3.1-pro", "Kimi K3.1 Pro · Neuralwatt"],
    ["synthetic/hf:moonshotai/Kimi-K3.1-Pro", "Kimi K3.1 Pro"],
    ["openrouter/moonshotai/kimi-k3.1-pro", "Kimi K3.1 Pro"],
    [raw, raw],
    ["hf:moonshotai/Kimi-K3.1-Pro", "Kimi K3.1 Pro"],
  ]);
  const sources = pickerSources([aperture]);
  assert.deepEqual(
    sources.map(({ name, models }) => [
      name,
      models.map((model) => model.name),
    ]),
    [
      ["Neuralwatt", ["Kimi K3.1 Pro"]],
      ["Synthetic", ["Kimi K3.1 Pro"]],
      ["Openrouter", ["Kimi K3.1 Pro"]],
      ["Aperture", [raw, "Kimi K3.1 Pro"]],
    ],
  );
  const shared = pickerSources([
    aperture,
    gateway("b", "Other", [["openrouter/model", "Model · OpenRouter"]]),
  ]);
  assert.deepEqual(
    shared.map(({ name }) => name),
    [
      "Neuralwatt",
      "Synthetic",
      "OpenRouter · Aperture",
      "Aperture",
      "OpenRouter · Other",
    ],
  );
  assert.equal(shortModelName(raw, raw), raw);
});

it("strips a catalog suffix independently of the Roam provider name", () => {
  assert.equal(
    shortModelName(
      "GLM-5.3-Flash · Neuralwatt",
      "neuralwatt/glm-5.3-flash",
      "gateway",
      "Gateway",
    ),
    "GLM-5.3-Flash",
  );
  assert.equal(shortModelName("GLM-5.3-Flash"), "GLM-5.3-Flash");
});

it("keeps middle dots that belong to the model name", () => {
  assert.equal(
    shortModelName("Flash · Experimental", "flash", "northwind"),
    "Flash · Experimental",
  );
  assert.equal(
    shortModelName("Flash · Experimental · NORTHWIND", "flash", "northwind"),
    "Flash · Experimental",
  );
});

it("updates the person's catalog over Chord and keeps same-name models separate", async () => {
  const server = await testServer({ plugins: [TEST_MODEL_PROVIDER] }, context);
  const dom = new JSDOM("", { pretendToBeVisual: true });
  Object.assign(globalThis, {
    window: dom.window,
    document: dom.window.document,
  });
  try {
    const person = await owner(server, context);
    const client = await server.client(person, context);
    const { pi: workspace } = await thingsStore(server.host, context);
    const make = (name: string) =>
      testModelProvider(server, { workspace, by: person, name }, context);
    const first = await make("Northwind");
    const initial = Promise.withResolvers<ModelCatalog>();
    const changed = Promise.withResolvers<ModelCatalog>();
    const timeout = setTimeout(() => {
      const error = new Error("Roam catalog did not arrive");
      initial.reject(error);
      changed.reject(error);
    }, 10_000);
    const stop = watchModels(
      client,
      { workspace: PI_WORKSPACE, agents: "new" },
      [
        { provider: first, model: "not-offered" },
        { provider: first, model: "faux-thinking" },
        { provider: first, model: "faux-1" },
      ],
      (catalog) => {
        if (catalog.status !== "ready") return;
        if (
          catalog.sources.some(
            ({ id, models }) => id === first && models.length,
          )
        )
          initial.resolve(catalog);
        if (
          catalog.sources.some(
            ({ name, models }) => name === "Acme" && models.length,
          )
        )
          changed.resolve(catalog);
      },
    );
    try {
      const updated = (async () => {
        const catalog = await initial.promise;
        assert.deepEqual(
          catalog.recent.map(({ model }) => model),
          ["faux-thinking", "faux-1"],
        );
        assert.deepEqual(catalog.recent[1]?.thinkingLevels, ["off"]);
        assert.ok(catalog.recent[0]?.thinkingLevels.includes("high"));
        const second = await make("Acme");
        const after = await changed.promise;
        const copies = after.sources
          .flatMap(({ models }) => models)
          .filter(({ model }) => model === "faux-1");
        assert.deepEqual(
          copies
            .filter(({ provider }) => provider === first || provider === second)
            .map(({ source }) => source)
            .sort(),
          ["Acme", "Northwind"],
        );
        assert.equal(after.recent.length, 2);
      })();
      await Promise.all([updated, changed.promise]);
    } finally {
      clearTimeout(timeout);
      stop();
    }
  } finally {
    dom.window.close();
    await server.close(context);
  }
});

it("reads the selected model's display name and context window from Roam's session model list", async () => {
  const server = await testServer({ plugins: [TEST_MODEL_PROVIDER] }, context);
  try {
    const worker = await testHarness(
      server,
      { plugins: [], settings: "agent thing" },
      context,
    );
    try {
      const person = await owner(server, context);
      const client = await server.client(person, context);
      const dom = new JSDOM("", { pretendToBeVisual: true });
      Object.assign(globalThis, {
        window: dom.window,
        document: dom.window.document,
      });
      const result = Promise.withResolvers<ComposerModel>();
      const timeout = setTimeout(
        () => result.reject(new Error("Roam model list did not arrive")),
        6_000,
      );
      const stop = watchComposerModel(
        client,
        { session: worker.session, conversation: ROOT_MAIN },
        (model) => {
          if (model.contextWindow && model.canChoose) result.resolve(model);
        },
      );
      try {
        const model = await result.promise;
        assert.equal(model.name, "faux-1");
        assert.equal(model.contextWindow, 128_000);
        const answer = fauxAssistantMessage("Done");
        const used = contextUsed([
          {
            model: [
              {
                ...answer,
                usage: {
                  ...answer.usage,
                  input: 48_600,
                  output: 40,
                  totalTokens: 48_640,
                },
              },
            ],
          },
        ]);
        assert.equal(used, 48_640);
        assert.equal(
          usageLabel(used, model.contextWindow, 0.42),
          "38% · $0.42",
        );
        assert.equal(usageLabel(used, model.contextWindow, 0), "38%");
        assert.equal(usageLabel(undefined, model.contextWindow, 0), undefined);
      } finally {
        clearTimeout(timeout);
        stop();
        dom.window.close();
      }
    } finally {
      await worker.close(context);
    }
  } finally {
    await server.close(context);
  }
});

it("reads back a conversation-specific model and thinking change, and keeps it after a refusal", async () => {
  const server = await testServer({ plugins: [TEST_MODEL_PROVIDER] }, context);
  try {
    const worker = await testHarness(
      server,
      { plugins: [], settings: "agent thing" },
      context,
    );
    try {
      const person = await owner(server, context);
      const client = await server.client(person, context);
      const place = { session: worker.session, conversation: ROOT_MAIN };
      const held = await client.get(ConversationChoice, place, context);
      const original = await until(
        held.model,
        (model) => model !== null,
        context,
      );
      assert.ok(original);
      const choice = {
        provider: original.provider,
        model: ids.model("faux-thinking"),
        thinking: "high",
      } as const;
      await setConversationModel(
        client,
        place.session,
        place.conversation,
        choice,
        context,
      );
      const committed = await until(
        held.model,
        (model) => model?.model === choice.model,
        context,
      );
      assert.deepEqual(committed, choice);
      await assert.rejects(
        setConversationModel(
          client,
          place.session,
          place.conversation,
          { ...choice, model: ids.model("not-offered"), thinking: "off" },
          context,
        ),
        /not offered/,
      );
      assert.deepEqual(held.model.value, choice);
    } finally {
      await worker.close(context);
    }
  } finally {
    await server.close(context);
  }
});

it("makes a session with its chosen model without writing the place default", async () => {
  const server = await testServer({ plugins: [TEST_MODEL_PROVIDER] }, context);
  try {
    const person = await owner(server, context);
    const client = await server.client(person, context);
    const root = await client.get(
      Workspace,
      { workspace: PI_WORKSPACE },
      context,
    );
    const maker = withTicks<typeof Workspace, ["make"]>(root, "make");
    assert.ok(maker?.makeWorkspace);
    const { workspace } = await maker.makeWorkspace(
      { kind: Project.name, name: "Northwind", input: { folder: server.home } },
      context,
    );
    const provider = await testModelProvider(
      server,
      { workspace, by: person, name: "Northwind" },
      context,
    );
    const list = await client.get(
      ThingsList,
      { workspace, kind: SessionDefaultsKind.name, from: "here" },
      context,
    );
    const watch = await list.list.watch(context);
    const row = watch.value.rows.at(-1);
    await watch.stop();
    list.release();
    const thing = row && idOf(SessionDefaultsKind, row);
    assert.ok(thing);
    const held = await client.get(
      SessionDefaultsKind.contract,
      { workspace, thing },
      context,
    );
    const edit = withTicks<typeof SessionDefaultsKind.contract, ["edit"]>(
      held,
      "edit",
    );
    assert.ok(edit?.setFields);
    const defaultModel = {
      provider,
      model: ids.model("faux-1"),
      thinking: "off",
    } as const;
    await edit.setFields({ model: defaultModel }, context);
    const choice = {
      provider,
      model: ids.model("faux-thinking"),
      thinking: "high",
    } as const;
    const session = await makeSession(client, workspace, context, choice);
    const created = await client.get(
      ConversationChoice,
      { session, conversation: ROOT_MAIN },
      context,
    );
    const createdModel = await until(
      created.model,
      (model) => model !== null,
      context,
    );
    assert.deepEqual(createdModel, choice);
    const regular = await makeSession(client, workspace, context);
    const inherited = await client.get(
      ConversationChoice,
      { session: regular, conversation: ROOT_MAIN },
      context,
    );
    const inheritedModel = await until(
      inherited.model,
      (model) => model !== null,
      context,
    );
    assert.deepEqual(inheritedModel, defaultModel);
    assert.deepEqual(edit.defaults.value.model, defaultModel);
  } finally {
    await server.close(context);
  }
});

it("reports a signed-out source and then a catalog failure on its live row", {
  timeout: 15_000,
}, async () => {
  const server = await testServer({}, context);
  const dom = new JSDOM("", { pretendToBeVisual: true });
  Object.assign(globalThis, {
    window: dom.window,
    document: dom.window.document,
  });
  try {
    const person = await owner(server, context);
    const client = await server.client(person, context);
    const runtime = await server.host.registry(ServerRuntime, context);
    const writeModelsConfig = async (anthropic: object) => {
      await writeFile(
        join(server.dataDir, "models.json"),
        JSON.stringify({ providers: { anthropic } }),
      );
      const { checked } = await runtime.value.config.check(context);
      assert.equal(checked, true);
    };
    await writeModelsConfig({ baseUrl: "https://northwind.example.invalid" });
    const signedOut = Promise.withResolvers<ModelCatalog["sources"][number]>();
    const failed = Promise.withResolvers<ModelCatalog["sources"][number]>();
    const stop = watchModels(
      client,
      { workspace: PI_WORKSPACE, agents: "new" },
      [],
      ({ sources }) => {
        for (const source of sources) {
          if (source.issue === "Sign in again") signedOut.resolve(source);
          if (
            source.issue &&
            source.issue !== "Sign in again" &&
            source.issue !== "Couldn’t load models."
          )
            failed.resolve(source);
        }
      },
    );
    try {
      const before = await waitForSource(signedOut.promise);
      assert.deepEqual(before.models, []);
      await writeModelsConfig({ baseUrl: 5 });
      const after = await waitForSource(failed.promise);
      assert.equal(after.id, before.id);
      assert.deepEqual(after.models, []);

      async function waitForSource<T>(result: Promise<T>): Promise<T> {
        const failure = Promise.withResolvers<never>();
        const deadline = setTimeout(
          () => failure.reject(new Error("Source status did not arrive")),
          5_000,
        );
        try {
          return await Promise.race([result, failure.promise]);
        } finally {
          clearTimeout(deadline);
        }
      }
    } finally {
      stop();
    }
  } finally {
    dom.window.close();
    await server.close(context);
  }
});
