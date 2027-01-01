import assert from "node:assert/strict";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { ROOT_MAIN } from "@earendil-works/pi-roam/v1/sessions";
import {
  owner,
  TEST_MODEL_PROVIDER,
  testHarness,
  testServer,
} from "@earendil-works/pi-roam/v1/testing";
import { fauxAssistantMessage } from "@earendil-works/pi-roam/v1/worker";
import { JSDOM } from "jsdom";
import {
  contextUsed,
  shortModelName,
  usageLabel,
  watchComposerModel,
} from "../src/composer-model.ts";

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
      const result = Promise.withResolvers<{
        name: string;
        contextWindow?: number;
      }>();
      const timeout = setTimeout(
        () => result.reject(new Error("Roam model list did not arrive")),
        6_000,
      );
      const stop = watchComposerModel(
        client,
        { session: worker.session, conversation: ROOT_MAIN },
        (model) => {
          if (model?.contextWindow) result.resolve(model);
        },
      );
      try {
        const model = await result.promise;
        assert.deepEqual(model, { name: "faux-1", contextWindow: 128_000 });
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
