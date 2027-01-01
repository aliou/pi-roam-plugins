import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import { once } from "node:events";
import { cp, mkdtemp, rm, writeFile } from "node:fs/promises";
import {
  createServer,
  type IncomingHttpHeaders,
  type ServerHttp2Session,
  type ServerHttp2Stream,
} from "node:http2";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it, type TestContext } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import {
  type Ctx,
  BACKGROUND_CONTEXT as context,
  epochNow,
  idOf,
  MyMarks,
  type PiRoamPrincipal,
  Question,
  Request,
  SessionRequestWrites,
  sessionOf,
  until,
  withTicks,
} from "@earendil-works/pi-roam/v1";
import {
  makeThing,
  makeWorkspace,
  raiseAsServer,
  setRowFacts,
  Things,
} from "@earendil-works/pi-roam/v1/server";
import {
  ReadAt,
  type SessionSummary,
  SessionWorkspace,
} from "@earendil-works/pi-roam/v1/sessions";
import {
  ids,
  owner,
  ROOT_CONVERSATION,
  testServer,
  within,
} from "@earendil-works/pi-roam/v1/testing";
import { MyDevices, PushSettingsKind } from "../src/contract.ts";
import { Ledger } from "../src/server/notified.ts";

const directory = fileURLToPath(new URL("..", import.meta.url));
const target = {
  device: "test-1",
  token: "aa",
  source: "first-source",
  name: "Phone",
  topic: "test.example",
  environment: "sandbox",
} as const;
const wait = 700;

async function eventually(predicate: () => boolean | Promise<boolean>) {
  for (let i = 0; i < 150; i++) {
    if (await predicate()) return;
    await delay(20);
  }
  assert.fail("Expected state did not arrive");
}

async function localPush(t: TestContext) {
  const http = createServer();
  const sessions = new Set<ServerHttp2Session>();
  const received: {
    event: string;
    path: string;
    title: string;
    session: string;
    source: string;
  }[] = [];
  let reject = false;
  http.on("session", (session) => {
    sessions.add(session);
    session.once("close", () => sessions.delete(session));
  });
  http.on(
    "stream",
    (stream: ServerHttp2Stream, headers: IncomingHttpHeaders) => {
      const path = String(headers[":path"]);
      let body = "";
      stream.setEncoding("utf8");
      stream.on("data", (text: string) => {
        body += text;
      });
      stream.once("end", () => {
        const {
          aps,
          roam,
        }: {
          aps: { alert: { title: string } };
          roam: { event: string; session: string; source: string };
        } = JSON.parse(body);
        received.push({
          event: roam.event,
          path,
          title: aps.alert.title,
          session: roam.session,
          source: roam.source,
        });
        stream.respond({
          ":status": reject && path === "/3/device/aa" ? 410 : 200,
        });
        stream.end();
      });
    },
  );
  http.listen(0, "127.0.0.1");
  await once(http, "listening");
  t.after(() => {
    for (const session of sessions) session.destroy();
    return new Promise<void>((resolve) => http.close(() => resolve()));
  });
  const address = http.address();
  assert.ok(address && typeof address !== "string");
  const origin = JSON.stringify(`http://127.0.0.1:${address.port}`);
  const plugin = await mkdtemp(join(tmpdir(), "roam-push-"));
  t.after(() => rm(plugin, { recursive: true, force: true }));
  for (const entry of ["plugin.ts", "plugin.json", "src", "web.tsx"]) {
    await cp(join(directory, entry), join(plugin, entry), { recursive: true });
  }
  await writeFile(
    join(plugin, "server.ts"),
    `
import { defineFacet } from "@earendil-works/pi-roam/v1";
import { apnsClient } from "./src/server/apns.ts";
import { servePush } from "./src/server/serve.ts";
export default defineFacet((host) => servePush(host, apnsClient({ sandbox: ${origin}, production: ${origin} }, 5, 5000), { done: ${wait}, question: ${wait} }));
`,
  );
  return {
    plugin,
    received,
    reject: () => {
      reject = true;
    },
  };
}

it("ignores existing and settled activity, sends only eligible events, resumes without repeats and removes one rejected device", async (t) => {
  const local = await localPush(t);
  let server = await testServer(
    { plugins: [local.plugin], leaveOut: ["runner"] },
    context,
  );
  t.after(() => server.close(context));
  const principal = await owner(server, context);
  const asOwner = <T>(fn: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>) =>
    server.host.root(fn, context, { principal });
  const configured = () =>
    asOwner(async (ctx) => {
      const mine = await ctx.get(MyDevices, {});
      return mine.configured.value;
    });
  const withoutSettings = await configured();
  assert.equal(withoutSettings, false);

  const { workspace, global, settings } = await server.host.root(
    async (ctx) => {
      const things = await ctx.get(Things, {});
      const global = await things.pi({}, ctx);
      const by = { kind: "person", person: principal.person } as const;
      const { workspace } = await makeWorkspace(
        things,
        SessionWorkspace,
        { workspace: global, name: "Task", input: {}, by },
        ctx,
      );
      const { thing } = await makeThing(
        things,
        PushSettingsKind,
        { workspace: global, name: "Push", input: {}, by },
        ctx,
      );
      const settings = idOf(PushSettingsKind, {
        thing,
        kind: PushSettingsKind.name,
      });
      assert.ok(settings);
      return { workspace, global, settings };
    },
    context,
  );
  const session = sessionOf(workspace);
  const withoutKey = await configured();
  assert.equal(withoutKey, false);
  const { privateKey } = generateKeyPairSync("ec", {
    namedCurve: "prime256v1",
    privateKeyEncoding: { type: "pkcs8", format: "pem" },
  });
  await eventually(() =>
    asOwner(async (ctx) => {
      const held = await ctx.get(PushSettingsKind.contract, {
        workspace: global,
        thing: settings,
      });
      const edit = withTicks(held, "edit");
      assert.ok(edit);
      try {
        await edit.configure(
          { teamId: "TESTTEAM01", keyId: "TESTKEY001", key: privateKey },
          ctx,
        );
        return true;
      } catch (error) {
        if (
          error instanceof Error &&
          error.message === "Could not save an APNs private key."
        )
          return false;
        throw error;
      }
    }),
  );
  const withKey = await configured();
  assert.equal(withKey, true);

  let answeredAt = epochNow();
  async function report(
    run: SessionSummary["run"],
    answer = false,
    busy = run === "busy" ? 1 : 0,
  ) {
    if (answer) answeredAt = epochNow();
    await server.host.root(async (ctx) => {
      const things = await ctx.get(Things, {});
      await setRowFacts(
        things,
        SessionWorkspace,
        {
          row: session,
          touchedAt: epochNow(),
          summary: {
            run,
            busy,
            answeredAt,
            main: ROOT_CONVERSATION,
          },
        },
        ctx,
      );
    }, context);
  }

  function raise(invocation: string) {
    return server.host.root(
      async (ctx) => {
        const requests = await ctx.get(SessionRequestWrites, { session });
        return requests.raise(
          {
            type: Question.name,
            input: { question: "Proceed?" },
            workspace,
            why: "Decision needed",
            origin: {
              conversation: ROOT_CONVERSATION,
              toolCall: `test-${invocation}`,
            },
            invocation,
          },
          ctx,
        );
      },
      context,
      { principal: { kind: "worker", session } },
    );
  }

  await report("idle");
  await raise("1");
  await asOwner(async (ctx) => {
    const mine = await ctx.get(MyDevices, {});
    await mine.register(target, ctx);
  });
  const recorded = (key: string) =>
    server.host.root(async (ctx) => {
      const ledger = await ctx.get(Ledger, {});
      return ledger.has({ person: principal.person, key }, ctx);
    }, context);
  await eventually(() => recorded("baseline"));
  await delay(wait * 2);
  assert.equal(local.received.length, 0);

  await report("idle", true);
  await eventually(() => local.received.length === 1);
  await raise("2");
  await eventually(() => local.received.length === 2);
  await report("failed");
  await eventually(() => local.received.length === 3);
  await report("stopped");

  await report("idle", true);
  await asOwner(async (ctx) => {
    const marks = await ctx.get(MyMarks, {});
    await marks.set(
      { workspace, row: session, mark: ReadAt.name, value: answeredAt },
      ctx,
    );
  });
  const { request } = await raise("3");
  await eventually(() => recorded(`request:${request}`));
  await asOwner(async (ctx) => {
    const held = await ctx.get(Request, { request });
    assert.ok(held.answer);
    await held.answer({ answer: { text: "Yes" } }, ctx);
  });
  await delay(wait * 2);
  assert.deepEqual(
    local.received.map(({ event }) => event),
    ["done", "needs-you", "blocked"],
  );

  const cutoff = Date.now() - 15 * 60_000;
  const expiredClaim = { person: principal.person, key: "request:expired" };
  await server.host.root(async (ctx) => {
    const ledger = await ctx.get(Ledger, {});
    const added = await ledger.add(
      { ...expiredClaim, raisedAt: cutoff + 30_000 },
      ctx,
    );
    assert.equal(added, true);
    await ledger.trimRequests(
      { person: principal.person, cutoff: cutoff + 60_000 },
      ctx,
    );
    const retained = await ledger.has(expiredClaim, ctx);
    assert.equal(retained, false);
  }, context);
  server = await server.restart(context);
  await server.host.root(async (ctx) => {
    const ledger = await ctx.get(Ledger, {});
    const floor = await ledger.trimRequests(
      { person: principal.person, cutoff: cutoff - 120_000 },
      ctx,
    );
    assert.ok(floor >= cutoff + 60_000);
    const replayed = await ledger.add(
      { ...expiredClaim, raisedAt: cutoff + 30_000 },
      ctx,
    );
    assert.equal(replayed, false);
  }, context);
  await delay(wait * 2);
  assert.equal(local.received.length, 3);
  local.reject();
  await asOwner(async (ctx) => {
    const mine = await ctx.get(MyDevices, {});
    await until(
      mine.configured,
      Boolean,
      within("configured after restart", ctx),
    );
    await mine.register({ ...target, device: "test-2", token: "bb" }, ctx);
    const events = {
      done: false,
      "needs-you": true,
      blocked: true,
      stopped: false,
    };
    await mine.setPreferences(
      { device: "test-2", level: "custom", events, previews: false },
      ctx,
    );
    await mine.register(
      { ...target, device: "test-2", token: "cc", source: "second-source" },
      ctx,
    );
    const rejected = await mine.test({ device: target.device }, ctx);
    assert.equal(rejected, "rejected");
    const list = await until(
      mine.devices,
      ({ rows }) => rows.length === 1 && rows[0]?.device === "test-2",
      within("only the surviving device", ctx),
    );
    assert.equal(Object.hasOwn(list.rows[0] ?? {}, "token"), false);
    assert.equal(Object.hasOwn(list.rows[0] ?? {}, "source"), false);
    assert.equal(list.rows[0]?.level, "custom");
    assert.equal(list.rows[0]?.previews, false);
    assert.deepEqual(list.rows[0]?.events, events);
    const sent = await mine.test({ device: "test-2" }, ctx);
    assert.equal(sent, "sent");
  });
  assert.ok(
    local.received.some(
      ({ path, event, source }) =>
        path === "/3/device/cc" &&
        event === "test" &&
        source === "second-source",
    ),
  );
  await t.test(
    "session request uses the session name, not the workspace path",
    () => {
      assert.equal(local.received[1]?.title, "Task");
      assert.equal(local.received[1]?.source, target.source);
    },
  );
  await asOwner(async (ctx) => {
    const mine = await ctx.get(MyDevices, {});
    await mine.setPreferences(
      {
        device: "test-2",
        level: "most",
        events: {
          done: true,
          "needs-you": true,
          blocked: true,
          stopped: false,
        },
        previews: true,
      },
      ctx,
    );
  });
  await t.test(
    "answer waits for the main run to go idle even with another conversation busy",
    async () => {
      const count = local.received.length;
      await report("busy", true);
      await delay(wait * 2);
      assert.equal(local.received.length, count);
      await report("idle", false, 1);
      await eventually(() => local.received.length === count + 1);
      assert.equal(local.received.at(-1)?.event, "done");
    },
  );

  await t.test(
    "a request without a conversation reaches the owner without a session target",
    async () => {
      const count = local.received.length;
      await server.host.root(async (ctx) => {
        const things = await ctx.get(Things, {});
        await raiseAsServer(
          things,
          Question,
          {
            workspace: global,
            by: { kind: "plugin", plugin: ids.plugin("test.maker") },
            why: "Decision needed",
            input: { question: "Proceed?" },
            to: [principal.person],
          },
          ctx,
        );
      }, context);
      await eventually(() => local.received.length === count + 1);
      assert.equal(local.received.at(-1)?.event, "needs-you");
      assert.equal(local.received.at(-1)?.session, "");
    },
  );
  const count = local.received.length;
  await report("busy", true);
  await delay(wait * 2);
  assert.equal(local.received.length, count);
});
