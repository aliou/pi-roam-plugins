import assert from "node:assert/strict";
import { once } from "node:events";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import {
  BACKGROUND_CONTEXT as context,
  epochNow,
  Question,
  SessionRequestWrites,
  sessionOf,
} from "@earendil-works/pi-roam/v1";
import {
  makeWorkspace,
  setRowFacts,
  Things,
} from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
  owner,
  ROOT_CONVERSATION,
  testServer,
} from "@earendil-works/pi-roam/v1/testing";

const probe = fileURLToPath(new URL("./fixture", import.meta.url));

it("a server facet watches session answers, failures, personal read marks and requests as a person", async (t) => {
  const server = await testServer({ plugins: [probe] }, context);
  t.after(() => server.close(context));
  const principal = await owner(server, context);
  const workspace = await server.host.root(async (ctx) => {
    const things = await ctx.get(Things, {});
    const pi = await things.pi({}, ctx);
    const made = await makeWorkspace(
      things,
      SessionWorkspace,
      {
        workspace: pi,
        name: "Task",
        input: {},
        by: { kind: "person", person: principal.person },
      },
      ctx,
    );
    return made.workspace;
  }, context);
  const session = sessionOf(workspace);
  const answeredAt = epochNow();
  const report = (run: "idle" | "failed") =>
    server.host.root(async (ctx) => {
      const things = await ctx.get(Things, {});
      await setRowFacts(
        things,
        SessionWorkspace,
        {
          row: session,
          touchedAt: epochNow(),
          summary: { run, busy: 0, answeredAt, main: ROOT_CONVERSATION },
        },
        ctx,
      );
    }, context);
  const signal = AbortSignal.timeout(20_000);
  const ready = once(process, "ad.push-probe:ready", { signal });
  const read = once(process, "ad.push-probe:read", { signal });
  const result = once(process, "ad.push-probe:result", { signal });
  read.catch(() => {});
  result.catch(() => {});
  process.emit("ad.push-probe:observe", {
    principal,
    session,
    question: Question.name,
  });
  await Promise.race([
    ready,
    result.then(([error]) => {
      if (error) throw error;
    }),
  ]);

  await report("idle");
  await Promise.race([
    read,
    result.then(([error]) => {
      if (error) throw error;
    }),
  ]);

  await server.host.root(
    async (ctx) => {
      const requests = await ctx.get(SessionRequestWrites, { session });
      const { status } = await requests.raise(
        {
          type: Question.name,
          input: { question: "Proceed?" },
          workspace,
          why: "Decision needed",
          origin: { conversation: ROOT_CONVERSATION, toolCall: "test-call" },
          invocation: "1",
        },
        ctx,
      );
      assert.equal(status, "open");
    },
    context,
    { principal: { kind: "worker", session } },
  );

  await report("failed");
  const [error] = await result;
  if (error) throw error;
});
