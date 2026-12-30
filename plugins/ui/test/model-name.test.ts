import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type {
  ModelChoice,
  ThinkingLevel,
} from "@earendil-works/pi-roam/v1/harness";
import type { ProviderRows } from "@earendil-works/pi-roam/v1/providers";
import { modelName } from "../src/web/model/model-name.ts";

const cost = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
const model = (id: string, reasoning: boolean) => ({
  model: id,
  name: id,
  reasoning,
  thinkingLevels: ["off", "high"],
  contextWindow: 1000,
  cost,
});
const rows: unknown = [
  {
    provider: "thing-1",
    name: "Acme",
    providerName: "acme",
    models: [
      model("large", true),
      model("small", false),
      model("northwind/large", true),
    ],
  },
];
const providers = rows as readonly ProviderRows[];

const choose = (id: string, thinking: ThinkingLevel) =>
  modelName(
    { provider: "thing-1", model: id, thinking } as ModelChoice,
    providers,
  );

describe("the model below the composer", () => {
  it("names the provider, the model and the short thinking level", () => {
    assert.deepEqual(choose("large", "xhigh"), {
      model: "acme/large",
      thinking: ":xhi",
    });
  });

  it("says off for a reasoning model with thinking off", () => {
    assert.equal(choose("large", "off").thinking, ":off");
  });

  it("shows no level for a model that doesn't reason", () => {
    assert.equal(choose("small", "high").thinking, "");
  });

  it("keeps an id that already names its provider", () => {
    assert.equal(choose("northwind/large", "high").model, "northwind/large");
  });

  it("shows the id of a model no longer offered", () => {
    assert.deepEqual(choose("gone", "high"), {
      model: "acme/gone",
      thinking: "",
    });
  });
});
