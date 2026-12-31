import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
  BACKGROUND_CONTEXT as context,
  idOf,
  withTicks,
} from "@earendil-works/pi-roam/v1";
import {
  owner,
  type TestServer,
  testServer,
  thingsStore,
} from "@earendil-works/pi-roam/v1/testing";
import { HintsKind } from "../src/contract.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

describe("the hints setting at a place", () => {
  let server: TestServer;
  let me: Awaited<ReturnType<typeof owner>>;

  before(async () => {
    server = await testServer({ plugins: [ROOT] }, context);
    me = await owner(server, context);
  });

  after(async () => {
    await server?.close(context);
  });

  it("is seeded at Global with the default file, and holds a path it is set to", async () => {
    const store = await thingsStore(server.host, context);
    const rows = await store.placesIn(store.pi, context);
    const row = rows.find((each) => each.kind === HintsKind.name);
    assert.ok(row !== undefined);
    if (row === undefined) return;
    const id = idOf(HintsKind, { thing: row.thing, kind: row.kind });
    assert.ok(id !== undefined);
    if (id === undefined) return;
    const read = () =>
      server.host.root(
        async (ctx) => {
          const held = await ctx.get(HintsKind.contract, {
            workspace: store.pi,
            thing: id,
          });
          return withTicks(held, "read")?.["completion-file"].value;
        },
        context,
        { principal: me },
      );
    const first = await read();
    assert.equal(first, "");
    await server.host.root(
      async (ctx) => {
        const held = await ctx.get(HintsKind.contract, {
          workspace: store.pi,
          thing: id,
        });
        const edit = withTicks(held, "edit");
        assert.ok(edit !== undefined);
        await edit?.set(
          { "completion-file": "~/dots/pi/completion.json" },
          ctx,
        );
      },
      context,
      { principal: me },
    );
    const next = await read();
    assert.equal(next, "~/dots/pi/completion.json");
  });
});
