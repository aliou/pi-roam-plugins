import assert from "node:assert/strict";
import { after, before, beforeEach, describe, it } from "node:test";
import {
  BACKGROUND_CONTEXT as context,
  until,
} from "@earendil-works/pi-roam/v1";
import { Place, person, thingsStore } from "@earendil-works/pi-roam/v1/testing";
import { ClientStore } from "../src/server/settings/client-store.ts";
import { CLIENT, startIdp } from "./idp.ts";
import { type Pi, startPi } from "./pi.ts";

let pi: Pi;

before(async () => {
  pi = await startPi();
});

after(() => pi?.close());

beforeEach(() => {
  Object.assign(pi.idp, {
    user: { id: 1, login: "ada@example.com" },
    tagged: false,
    signature: "own",
    nonce: "asked",
  });
});

describe("before it is set up", () => {
  it("starts no sign-in and shows no button", async () => {
    const answer = await pi.post("start", { link: false });
    assert.equal(answer.status, 403);
    assert.match(answer.error ?? "", /isn't set up/);
    const page = await fetch(`http://127.0.0.1:${pi.server.port}/`);
    const text = await page.text();
    assert.doesNotMatch(text, /Sign in with Tailscale/);
  });

  it("refuses an issuer that isn't https or doesn't answer", async () => {
    for (const issuer of ["http://idp.ts.pango-lin.net", "http://127.0.0.1:9"])
      await assert.rejects(pi.configure(pi.me, { ...CLIENT, issuer }));
  });
});

describe("once it is set up", () => {
  before(async () => {
    await pi.configure(pi.me, { ...CLIENT, issuer: pi.idp.issuer });
  });

  it("shows the button on the signed-out page", async () => {
    const page = await fetch(`http://127.0.0.1:${pi.server.port}/`);
    const text = await page.text();
    assert.match(text, /Sign in with Tailscale/);
  });

  it("keeps the secret when it is left out, for the same issuer only", async () => {
    const { clientId } = CLIENT;
    await pi.configure(pi.me, { clientId, issuer: pi.idp.issuer });
    const other = await startIdp();
    await assert.rejects(
      pi.configure(pi.me, { clientId, issuer: other.issuer }),
    );
    other.close();
  });

  it("refuses an account linked to no one, and makes no person", async () => {
    const store = await thingsStore(pi.server.host, context);
    const before = await store.persons(context);
    const answer = await pi.visit(false);
    assert.equal(answer.status, 403);
    assert.match(answer.error ?? "", /ada@example\.com isn't linked/);
    const after = await store.persons(context);
    assert.equal(after.length, before.length);
  });

  it("links only for someone signed in, in the browser that started", async () => {
    const anonymous = await pi.post("start", { link: true });
    assert.equal(anonymous.status, 403);
    const token = pi.server.token(pi.me);
    const attempt = await pi.throughIdp(true, token);
    const otherBrowser = await pi.post("callback", attempt);
    assert.equal(otherBrowser.status, 403);
    const signIn = await pi.visit(false);
    assert.equal(signIn.status, 403);
  });

  it("signs in as the existing owner once linked, until unlinked", async () => {
    const linked = await pi.visit(true, pi.server.token(pi.me));
    assert.equal(linked.status, 200, linked.error);
    assert.match(linked.open ?? "", /modal=pi\.chrome\.me\/profile/);
    const shown = await pi.shownLink(pi.me);
    assert.deepEqual(shown, { kind: "linked", account: "ada@example.com" });
    const signedIn = await pi.visit(false);
    await pi.assertSignedIn(signedIn.token, pi.me.person);
    await pi.unlink(pi.me);
    const gone = await pi.shownLink(pi.me);
    assert.deepEqual(gone, { kind: "none" });
    await pi.assertSignedIn(signedIn.token, undefined);
    const again = await pi.visit(false);
    assert.equal(again.status, 403);
  });

  it("matches the account by its ID, not its login", async () => {
    await pi.visit(true, pi.server.token(pi.me));
    pi.idp.user = { id: 1, login: "renamed@example.com" };
    const renamed = await pi.visit(false);
    await pi.assertSignedIn(renamed.token, pi.me.person);
    pi.idp.user = { id: 2, login: "ada@example.com" };
    const impostor = await pi.visit(false);
    assert.equal(impostor.status, 403);
    await pi.unlink(pi.me);
  });

  it("links an account to one person only", async () => {
    await pi.visit(true, pi.server.token(pi.me));
    const bob = await person(pi.server, { name: "Bob" }, context);
    const answer = await pi.visit(true, pi.server.token(bob));
    assert.equal(answer.status, 403);
    assert.match(answer.error ?? "", /already linked/);
    await pi.unlink(pi.me);
  });

  it("takes an answer once, and only with the handle it started with", async () => {
    await pi.visit(true, pi.server.token(pi.me));
    const attempt = await pi.throughIdp(false);
    const stolen = await pi.post("callback", { ...attempt, handle: "other" });
    assert.equal(stolen.status, 403);
    const first = await pi.post("callback", attempt);
    assert.equal(first.status, 200);
    const replayed = await pi.post("callback", attempt);
    assert.equal(replayed.status, 403);
    await pi.unlink(pi.me);
  });

  it("refuses a forged signature", async () => {
    await pi.visit(true, pi.server.token(pi.me));
    pi.idp.signature = "forged";
    const forged = await pi.visit(false);
    assert.equal(forged.status, 403);
    await pi.unlink(pi.me);
  });

  it("refuses an answer that answers another nonce", async () => {
    await pi.visit(true, pi.server.token(pi.me));
    pi.idp.nonce = "other";
    const nonce = await pi.visit(false);
    assert.equal(nonce.status, 403);
    await pi.unlink(pi.me);
  });

  it("refuses an answer that answers another state", async () => {
    await pi.visit(true, pi.server.token(pi.me));
    const attempt = await pi.throughIdp(false);
    const search = attempt.search.replace(/state=[^&]+/, "state=other");
    const state = await pi.post("callback", { ...attempt, search });
    assert.equal(state.status, 403);
    await pi.unlink(pi.me);
  });

  it("says why Tailscale refused", async () => {
    pi.idp.tagged = true;
    const answer = await pi.visit(false);
    assert.equal(answer.status, 403);
    assert.match(answer.error ?? "", /tagged node/);
  });

  it("is added once, in Global only", async () => {
    const store = await thingsStore(pi.server.host, context);
    await assert.rejects(pi.addSettings(store.pi));
    const by = { kind: "person", person: pi.me.person } as const;
    const project = await store.makeWorkspace(
      { kind: Place.name, workspace: store.pi, name: "acme", input: {}, by },
      context,
    );
    await assert.rejects(pi.addSettings(project), /Global/);
  });

  it("forgets the client when its thing is deleted", async () => {
    const store = await thingsStore(pi.server.host, context);
    const thing = await pi.settings();
    await store.remove({ workspace: store.pi, thing }, context);
    const cleared = await pi.server.host.get(ClientStore, {}, context);
    await until(cleared.client, ({ hasSecret }) => !hasSecret, context);
    const answer = await pi.post("start", { link: false });
    assert.match(answer.error ?? "", /isn't set up/);
  });
});
