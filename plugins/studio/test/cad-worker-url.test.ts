import assert from "node:assert/strict";
import { cp, mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { SignIns } from "@earendil-works/pi-roam/v1/server/sign-in";
import { owner, testServer } from "@earendil-works/pi-roam/v1/testing";
import { studioPlugin } from "../plugin.ts";
import { cadScript } from "../src/cad-route.generated.ts";
import { cadBundle } from "../src/cad-runtime.generated.ts";
import { CadWorkerUrl } from "../src/cad-worker-url.ts";

it("serves CAD JavaScript with a worker-only CSP using a single-use Studio URL", async (test) => {
  const folder = await mkdtemp(join(tmpdir(), "studio-worker-url-"));
  test.after(() => rm(folder, { recursive: true, force: true }));
  await Promise.all(
    ["src", "src/web", "src/web/viewer"].map((path) =>
      mkdir(join(folder, path), { recursive: true }),
    ),
  );
  await Promise.all(
    [
      "plugin.json",
      "plugin.ts",
      "server.ts",
      "src/cad-route.generated.ts",
      "src/cad-runtime.generated.ts",
      "src/cad-worker-url.ts",
      "src/frame.ts",
      "src/web/viewer/frame-document.ts",
      "src/web/viewer/scene-runtime.generated.ts",
    ].map((path) =>
      cp(new URL(`../${path}`, import.meta.url), join(folder, path)),
    ),
  );
  const server = await testServer({ plugins: [folder] }, context);
  test.after(() => server.close(context));
  const me = await owner(server, context);
  const { signIn } = await server.host.root(async (ctx) => {
    const signIns = await ctx.get(SignIns, {});
    return signIns.issue(
      {
        person: me.person,
        name: me.name,
        provider: "test",
        subject: me.person,
        label: "Test browser",
        kind: "browser",
      },
      ctx,
    );
  }, context);
  const signed = await server.host.root(
    async (ctx) => {
      const route = await ctx.get(CadWorkerUrl, {});
      return route.address({}, ctx);
    },
    context,
    { principal: { ...me, signIn } },
  );
  const request = (path: string) =>
    fetch(`http://127.0.0.1:${server.port}${path}`, {
      headers: { "Sec-Fetch-Site": "same-origin", "Sec-Fetch-Dest": "worker" },
    });

  const unsigned = await request(studioPlugin.route(cadScript));
  assert.equal(unsigned.status, 401);
  const response = await request(signed);
  assert.equal(response.status, 200);
  assert.equal(
    response.headers.get("Content-Type"),
    "text/javascript; charset=utf-8",
  );
  assert.equal(
    response.headers.get("Content-Security-Policy"),
    "default-src 'none'; script-src 'wasm-unsafe-eval'",
  );
  assert.equal(response.headers.get("Cache-Control"), "no-store");
  const body = await response.text();
  assert.ok(body === cadBundle, "serves the generated worker unchanged");
  const replay = await request(signed);
  assert.equal(replay.status, 401);
});
