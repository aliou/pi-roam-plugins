import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { openNodeSqliteDatabase } from "@earendil-works/chord/sqlite/node";
import {
  constant,
  BACKGROUND_CONTEXT as context,
  createHost,
  defineFacet,
  memoryLinkPair,
  openStore,
  type PiRoamPrincipal,
  Server,
  Session,
  sqliteBackend,
} from "@earendil-works/pi-roam/v1";
import { callerKey, SessionAccess } from "@earendil-works/pi-roam/v1/server";
import { AgentKind } from "@earendil-works/pi-roam/v1/sessions";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { WorkerRuntime } from "@earendil-works/pi-roam/v1/worker";
import { HarnessPlugins } from "@earendil-works/pi-roam/v1/worker/harness";
import { Store } from "../src/artifacts.ts";
import { Library } from "../src/contract.ts";
import { projectSource } from "../src/project.ts";
import studio from "../worker.ts";

const session = ids.session("test-session");
const reader: PiRoamPrincipal = {
  kind: "person",
  person: ids.person("reader"),
  name: "Reader",
};
const writer: PiRoamPrincipal = {
  kind: "person",
  person: ids.person("writer"),
  name: "Writer",
};

async function workerFor(t: TestContext) {
  const database = await openNodeSqliteDatabase(":memory:");
  const store = await openStore(sqliteBackend(database), context);
  const server = createHost<PiRoamPrincipal>({
    address: Server(),
    principal: { kind: "server" },
    principalKey: callerKey,
    onError: (error) => assert.fail(error.kind),
  });
  const worker = createHost<PiRoamPrincipal>({
    address: Session({ session }),
    principal: { kind: "worker", session },
    principalKey: callerKey,
    store,
    onError: (error) => assert.fail(error.kind),
  });
  t.after(async () => {
    await worker.close(context);
    await server.close(context);
    await store.close(context);
  });
  const [up, down] = memoryLinkPair();
  worker.connect(up, { principal: { kind: "server" }, trusted: true }, context);
  server.accept(
    down,
    { principal: { kind: "worker", session }, trusted: true },
    context,
  );
  await server.load(
    [
      {
        name: "test.access",
        facet: defineFacet((host) => {
          host.serve(SessionAccess, ({ callerKey: caller }) => ({
            answer: constant({
              agentThing: ids.thing("agent", AgentKind),
              ticks: caller === callerKey(writer) ? ["read", "send"] : ["read"],
            }),
          }));
        }),
      },
    ],
    context,
  );
  await worker.load(
    [
      {
        name: "test.runtime",
        facet: defineFacet((host) => {
          host.serve(WorkerRuntime, {
            compose: () => Object.assign({} as WorkerRuntime, { session }),
          });
          host.serve(HarnessPlugins, { compose: () => new Map() });
        }),
      },
      { name: "ad.studio", facet: studio },
    ],
    context,
  );
  return worker;
}

test("the worker exposes Apply only to a person with Send access", async (t) => {
  const worker = await workerFor(t);
  for (const [principal, expected] of [
    [reader, ["manifest", "read", "source"]],
    [writer, ["apply", "manifest", "read", "send", "source"]],
  ] as const) {
    await worker.root(
      async (ctx) => {
        const library = await ctx.get(Library, { session });
        assert.deepEqual([...library.granted].sort(), expected);
      },
      context,
      { principal },
    );
  }
});

test("the worker commits one compiled revision when two Apply calls race from one base", async (t) => {
  const worker = await workerFor(t);
  const file = "blank.part";
  const original = `partdown 3
part "Blank" {
  param width = 4 mm in 1..6 mm
  sketch outline on xy { shape = rect(width, 2 mm) }
  body = extrude(outline, 2 mm)
}`;
  const source = projectSource({ entry: file, files: { [file]: original } });
  const initial = await worker.root(async (ctx) => {
    const store = await ctx.get(Store, {});
    const { row } = await store.save(
      { draft: { title: "Blank", source }, task: "base" },
      ctx,
    );
    return row;
  }, context);

  await worker.root(
    async (ctx) => {
      const {
        apply,
        manifest,
        source: read,
      } = await ctx.get(Library, { session });
      assert.ok(apply && manifest && read);
      const values = [5, 6];
      const results = await Promise.allSettled(
        values.map((value) =>
          apply(
            {
              artifact: initial.artifact,
              base: initial.version,
              task: initial.task,
              edits: [{ file, name: "width", value }],
            },
            ctx,
          ),
        ),
      );

      const winners = results.filter((result) => result.status === "fulfilled");
      const losers = results.filter((result) => result.status === "rejected");
      assert.equal(
        winners.length,
        1,
        results
          .map((result) =>
            result.status === "rejected"
              ? String(result.reason)
              : result.status,
          )
          .join("; "),
      );
      assert.equal(losers.length, 1);
      assert.match(String(losers[0]?.reason), /Open the latest revision/);
      const winner = winners[0]?.value;
      assert.ok(winner);
      assert.equal(winner.version, 2);
      assert.deepEqual(manifest.value.revisions, [initial, winner]);
      const saved = await read({ task: winner.task }, ctx);
      const width =
        values[results.findIndex((result) => result.status === "fulfilled")];
      assert.equal(
        saved,
        projectSource({
          entry: file,
          files: { [file]: original.replace("4 mm", `${width} mm`) },
        }),
      );
    },
    context,
    { principal: writer },
  );
});
