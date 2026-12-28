import type { Ctx, PersonId } from "@earendil-works/pi-roam/v1";
import type { HttpResponse } from "@earendil-works/pi-roam/v1/server";
import { SignInFlow } from "@earendil-works/pi-roam/v1/server/sign-in";
import { PROVIDER } from "../../contract.ts";
import { messages } from "../../messages.ts";
import { flowSubject, LinkStore } from "../links/link-store.ts";
import type { Account } from "../oidc.ts";
import { answer, refuse } from "./responses.ts";

export async function linkAccount(
  person: PersonId,
  { issuer, subject, account }: Account,
  ctx: Ctx,
): Promise<HttpResponse> {
  const store = await ctx.get(LinkStore, {});
  const identity = { issuer, subject };
  const linked = await store.link({ identity, person, account }, ctx);
  return linked
    ? answer({ open: "/?modal=pi.chrome.me/profile" })
    : refuse(messages("linkedElsewhere", account));
}

export async function signIn(
  { issuer, subject, account }: Account,
  label: string,
  ctx: Ctx,
): Promise<HttpResponse> {
  const store = await ctx.get(LinkStore, {});
  const flow = await ctx.get(SignInFlow, {});
  const identity = { issuer, subject };
  const known = { provider: PROVIDER, subject: flowSubject(identity) };
  const notLinked = refuse(messages("notLinked", account));

  const person = await store.personOf(identity, ctx);
  if (person === null) return notLinked;
  await flow.identify({ ...known, person }, ctx);
  const done = await flow.complete(
    { ...known, name: account, makes: "none", label, kind: "browser" },
    ctx,
  );
  if (done.kind === "refused") return notLinked;

  const stillLinked = await store.personOf(identity, ctx);
  if (stillLinked !== person) {
    await flow.revokeIdentity(known, ctx);
    return notLinked;
  }
  return answer({ token: done.issued.token, open: "/" });
}
