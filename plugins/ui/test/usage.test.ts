import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Spend } from "@earendil-works/pi-roam/v1/sessions";
import type { EntryRecord } from "@earendil-works/pi-roam/v1/web";
import {
  contextOf,
  conversationPrompt,
  hitRate,
  newestUsage,
  sessionCost,
} from "../src/web/usage/usage.ts";

const usage = (input: number, cacheRead: number, output: number) => ({
  input,
  cacheRead,
  cacheWrite: 0,
  output,
  totalTokens: input + cacheRead + output,
});
const entries = (...rows: readonly unknown[]) => rows as readonly EntryRecord[];
const answer = (input: number, cacheRead: number, output: number) => ({
  model: [{ role: "assistant", usage: usage(input, cacheRead, output) }],
});
const question = { model: [{ role: "user", content: "Hi" }] };

describe("the context", () => {
  it("is the newest answer's tokens", () => {
    assert.equal(
      contextOf(
        entries(answer(10, 0, 5), question, answer(20, 70, 10), question),
      ),
      100,
    );
  });

  it("is unknown right after a compaction, until the next answer", () => {
    const compacted = [answer(20, 70, 10), { head: 1, model: [] }];
    assert.equal(contextOf(entries(...compacted)), undefined);
    assert.equal(contextOf(entries(...compacted, answer(8, 0, 2))), 10);
  });
});

describe("the cache", () => {
  it("rates the newest request", () => {
    assert.equal(
      hitRate(newestUsage(entries(answer(100, 0, 1), answer(25, 75, 1)))),
      0.75,
    );
    assert.equal(hitRate(newestUsage(entries(question))), undefined);
  });

  it("sums the conversation's models and tools", () => {
    const docs = {
      "pi.usage": {
        models: { a: usage(10, 30, 0) },
        tools: { b: usage(10, 50, 0) },
      },
    };
    assert.equal(hitRate(conversationPrompt({ docs })), 0.8);
    assert.equal(hitRate(conversationPrompt({ docs: {} })), undefined);
  });
});

describe("the session's cost", () => {
  it("adds up every conversation and takes the newest answer's", () => {
    const costs = (total: number) => ({
      input: total,
      output: 0,
      cacheRead: 0,
      cacheWrite: 0,
      total,
    });
    const spend: unknown = {
      main: 1,
      conversations: [
        {
          conversation: 1,
          name: "",
          costs: costs(2),
          last: { entry: 9, cost: 0.5 },
        },
        {
          conversation: 2,
          name: "helper",
          costs: costs(1),
          last: { entry: 4, cost: 0.25 },
        },
        { conversation: 3, name: "idle", costs: costs(0), last: null },
      ],
    };
    assert.deepEqual(sessionCost(spend as Spend), {
      costs: costs(3),
      last: 0.5,
    });
  });
});
