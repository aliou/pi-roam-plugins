import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import type {
  Agent,
  ExecutionEnv,
  ToolRegistration,
} from "@earendil-works/pi-roam/v1/worker";
import { sessionEnvWrap } from "../src/worker/bash-env.ts";
import { TestExecutionEnv } from "./exec-env.ts";

const agent = (model?: Agent["model"]): Agent => ({
  model,
  thinkingLevel: "medium",
  extensions: [],
  tools: [],
  callable: [],
  deferred: [],
  sections: [],
});

type ToolApi = Parameters<ToolRegistration["execute"]>[1];
type ExecOptions = Parameters<ExecutionEnv["exec"]>[1];

type Provider = ReturnType<ToolApi["models"]["getProvider"]>;

const api = (
  model?: Agent["model"],
  apiEnv?: ToolApi["env"],
  provider?: Provider,
): ToolApi => {
  const models = { ...({} as ToolApi["models"]), getProvider: () => provider };
  return {
    ...({} as ToolApi),
    env: apiEnv,
    agent: async () => agent(model),
    models,
  } as ToolApi;
};

const calledWith = async (
  model?: Agent["model"],
  apiEnv?: ToolApi["env"],
  provider?: Provider,
): Promise<ToolApi | undefined> => {
  let seenApi: ToolApi | undefined;
  const tool = { name: "bash" } as ToolRegistration;
  tool.execute = async (_args, calledApi) => {
    seenApi = calledApi;
    return {};
  };
  const wrapped = sessionEnvWrap("session-1").wrap(tool);
  await wrapped.execute({}, api(model, apiEnv, provider), BACKGROUND_CONTEXT);
  return seenApi;
};

const run = async (env: ExecutionEnv, command: string): Promise<string> => {
  let output = "";
  const options: ExecOptions = {
    onOutput: (text) => {
      output += text;
    },
  };
  const result = await env.exec(command, options, BACKGROUND_CONTEXT);
  assert.deepEqual(result, { ok: true, value: { exitCode: 0 } });
  return output;
};

describe("sessionEnvWrap", () => {
  it("gives the command the session, provider, model and reasoning level over its own environment", async () => {
    using env = new TestExecutionEnv({ inheritEnv: false });
    const provider = { name: "Acme" } as Provider;
    const called = await calledWith(
      { provider: "p1", modelId: "model-1" },
      env,
      provider,
    );

    const output = await run(called?.env ?? env, "env MINE=1");

    assert.match(output, /^ROAM_SESSION_ID=session-1$/m);
    assert.match(output, /^ROAM_PROVIDER_ID=p1$/m);
    assert.match(output, /^ROAM_PROVIDER_NAME=Acme$/m);
    assert.match(output, /^ROAM_MODEL=model-1$/m);
    assert.match(output, /^ROAM_REASONING_LEVEL=medium$/m);
    assert.match(output, /^MINE=1$/m);
  });

  it("names no provider or model when the agent has none", async () => {
    using env = new TestExecutionEnv({ inheritEnv: false });
    const called = await calledWith(undefined, env);

    const output = await run(called?.env ?? env, "env");

    assert.match(output, /^ROAM_SESSION_ID=session-1$/m);
    assert.match(output, /^ROAM_REASONING_LEVEL=medium$/m);
    assert.doesNotMatch(output, /^ROAM_PROVIDER_ID=/m);
    assert.doesNotMatch(output, /^ROAM_PROVIDER_NAME=/m);
    assert.doesNotMatch(output, /^ROAM_MODEL=/m);
  });

  it("keeps the model's provider id when the catalog has no name for it", async () => {
    using env = new TestExecutionEnv({ inheritEnv: false });
    const called = await calledWith(
      { provider: "p1", modelId: "model-1" },
      env,
    );

    const output = await run(called?.env ?? env, "env");

    assert.match(output, /^ROAM_PROVIDER_ID=p1$/m);
    assert.match(output, /^ROAM_PROVIDER_NAME=p1$/m);
    assert.match(output, /^ROAM_MODEL=model-1$/m);
  });

  it("wraps the environment on the prototype chain and keeps the context", async () => {
    using env = new TestExecutionEnv({ inheritEnv: false });
    const called = await calledWith(undefined, env);

    assert.notEqual(called?.env, env);
    assert.equal(Object.getPrototypeOf(called?.env), env);
  });
});
