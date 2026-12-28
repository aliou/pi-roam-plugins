import assert from "node:assert/strict";
import { cp, mkdtemp, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  BACKGROUND_CONTEXT as context,
  idOf,
  type PersonId,
  type PiRoamPrincipal,
  type ThingId,
  until,
  type WorkspaceId,
  withTicks,
} from "@earendil-works/pi-roam/v1";
import { SignIns } from "@earendil-works/pi-roam/v1/server/sign-in";
import {
  owner,
  TEST_PLACES,
  testServer,
  thingsStore,
} from "@earendil-works/pi-roam/v1/testing";
import { MyLink, ROUTE, SettingsKind } from "../src/contract.ts";
import { startIdp } from "./idp.ts";

type Answer = {
  readonly status: number;
  readonly error?: string;
  readonly token?: string;
  readonly open?: string;
  readonly url?: string;
  readonly handle?: string;
};

export type Pi = Awaited<ReturnType<typeof startPi>>;

const PLUGIN = fileURLToPath(new URL("..", import.meta.url));

async function installedPlugin(): Promise<string> {
  const folder = await mkdtemp(join(tmpdir(), "tailscale-idp-"));
  for (const name of [
    "package.json",
    "plugin.json",
    "plugin.ts",
    "server.ts",
    "web.tsx",
    "src",
  ])
    await cp(join(PLUGIN, name), join(folder, name), { recursive: true });
  const client = await realpath(join(PLUGIN, "node_modules/openid-client"));
  await cp(dirname(client), join(folder, "node_modules"), {
    recursive: true,
    dereference: true,
  });
  return folder;
}

export async function startPi() {
  const idp = await startIdp();
  const installed = await installedPlugin();
  const server = await testServer(
    { plugins: [installed, TEST_PLACES] },
    context,
  );
  const me = await owner(server, context);
  idp.redirectUri = `http://127.0.0.1:${server.port}${ROUTE}callback`;

  async function addSettings(workspace: WorkspaceId): Promise<ThingId> {
    const store = await thingsStore(server.host, context);
    const by = { kind: "person", person: me.person } as const;
    const { name: kind } = SettingsKind;
    return store.make(
      { kind, workspace, name: "Tailscale IDP", input: {}, by },
      context,
    );
  }

  let added: Promise<ThingId> | undefined;

  async function settings() {
    const { pi } = await thingsStore(server.host, context);
    added ??= addSettings(pi);
    const thing = await added;
    const id = idOf(SettingsKind, { thing, kind: SettingsKind.name });
    assert.ok(id !== undefined);
    return id;
  }

  async function configure(
    principal: PiRoamPrincipal,
    change: { issuer: string; clientId: string; clientSecret?: string },
  ) {
    const store = await thingsStore(server.host, context);
    const id = await settings();
    return server.host.root(
      async (ctx) => {
        const held = await ctx.get(SettingsKind.contract, {
          workspace: store.pi,
          thing: id,
        });
        const edit = withTicks(held, "edit");
        assert.ok(edit !== undefined, "no Edit");
        await edit.configure(change, ctx);
      },
      context,
      { principal },
    );
  }

  async function post(
    path: string,
    body: unknown,
    token?: string,
  ): Promise<Answer> {
    const headers = new Headers({ "content-type": "application/json" });
    if (token !== undefined) headers.set("authorization", `Bearer ${token}`);
    const response = await fetch(
      `http://127.0.0.1:${server.port}${ROUTE}${path}`,
      {
        method: "POST",
        headers,
        body: JSON.stringify(body),
      },
    );
    const answer: Omit<Answer, "status"> = await response.json();
    return { status: response.status, ...answer };
  }

  async function throughIdp(link: boolean, token?: string) {
    const started = await post("start", { link }, token);
    assert.equal(started.status, 200, started.error);
    const redirect = await fetch(started.url ?? "", { redirect: "manual" });
    const back = new URL(redirect.headers.get("location") ?? "");
    return { search: back.search, handle: started.handle };
  }

  async function visit(link: boolean, token?: string): Promise<Answer> {
    return post("callback", await throughIdp(link, token), token);
  }

  async function assertSignedIn(
    token: string | undefined,
    expected: PersonId | undefined,
  ) {
    const signIns = await server.host.get(SignIns, {}, context);
    const principal = await signIns.verify(token ?? "", context);
    const signedIn =
      principal?.kind === "person" ? principal.person : undefined;
    assert.equal(signedIn, expected);
  }

  async function unlink(principal: PiRoamPrincipal) {
    await server.host.root(
      async (ctx) => {
        const mine = await ctx.get(MyLink, {});
        await mine.unlink(ctx);
      },
      context,
      { principal },
    );
  }

  async function shownLink(principal: PiRoamPrincipal) {
    return server.host.root(
      async (ctx) => {
        const mine = await ctx.get(MyLink, {});
        return until(mine.link, () => true, ctx);
      },
      context,
      { principal },
    );
  }

  async function close() {
    await server.close(context);
    idp.close();
    await rm(installed, { recursive: true, force: true });
  }

  return {
    idp,
    server,
    me,
    addSettings,
    settings,
    configure,
    post,
    throughIdp,
    visit,
    assertSignedIn,
    unlink,
    shownLink,
    close,
  };
}
