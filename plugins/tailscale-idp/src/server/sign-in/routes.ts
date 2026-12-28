import {
  bool,
  type Ctx,
  contribute,
  type FacetHost,
  obj,
  type PersonId,
  type PiRoamPrincipal,
  reportError,
  type Static,
  str,
} from "@earendil-works/pi-roam/v1";
import {
  checkValue,
  PageHeadScripts,
  PersonsRemoved,
} from "@earendil-works/pi-roam/v1/server";
import {
  SignInProviders,
  type SignInRoute,
} from "@earendil-works/pi-roam/v1/server/sign-in";
import { AuthorizationResponseError } from "openid-client";
import { tailscaleIdpPlugin } from "../../../plugin.ts";
import { PROVIDER, ROUTE } from "../../contract.ts";
import { messages } from "../../messages.ts";
import { LinkStore } from "../links/link-store.ts";
import { accountOf, authorize } from "../oidc.ts";
import { ClientStore } from "../settings/client-store.ts";
import { linkAccount, signIn } from "./accounts.ts";
import { Attempts } from "./attempts.ts";
import { browserLabel } from "./browser-label.ts";
import { readPage, serveFile, servePage } from "./pages.ts";
import { answer, refuse } from "./responses.ts";

const BODY_LIMIT = 16 * 1024;
const StartBody = obj({ link: bool() });
const CallbackBody = obj({
  search: str({ max: 8000 }),
  handle: str({ max: 200 }),
});

export function serveRoutes(host: FacetHost<PiRoamPrincipal>): void {
  contribute(host, tailscaleIdpPlugin.id("routes"), (self) => {
    const { client } = self.get(ClientStore, {});
    const links = self.get(LinkStore, {});
    const attempts = new Attempts();
    const page = servePage(self.registry(PageHeadScripts));
    const signedOutScript = readPage("signed-out.js").toString();
    self.contribute(SignInProviders, {
      name: PROVIDER,
      title: messages.message("provider"),
      routes: {
        "GET /": page,
        "GET /link": page,
        "GET /callback": page,
        "GET /sign-in.css": serveFile("sign-in.css", "text/css"),
        "GET /sign-in.js": serveFile("sign-in.js", "text/javascript"),
        "GET /tailscale.svg": serveFile("tailscale.svg", "image/svg+xml"),
        "POST /start": startRoute(attempts),
        "POST /callback": callbackRoute(attempts),
      },
    });
    self.contribute(
      PageHeadScripts,
      self.derive([client], ([{ hasSecret }]) => ({
        source: hasSecret ? signedOutScript : "",
        when: "signedOut" as const,
      })),
    );
    self.contribute(PersonsRemoved, async (persons, ctx) => {
      await links.forget({ persons: [...persons] }, ctx);
    });
  });
}

function startRoute(attempts: Attempts): SignInRoute {
  return async (request, ctx) => {
    const body = await request.json(BODY_LIMIT);
    if (checkValue(StartBody, body) !== undefined)
      return refuse(messages("failed"), 400);
    const { link } = body as Static<typeof StartBody>;
    const person = personOf(ctx);
    if (link && person === undefined) return refuse(messages("signedOut"));

    const store = await ctx.get(ClientStore, {});
    const client = await store.credentials({}, ctx);
    if (client === null) return refuse(messages("notConfigured"));
    try {
      const redirectUri = `${request.origin}${ROUTE}callback`;
      const { url, authorization } = await authorize(client, redirectUri);
      const linkTo = link ? person : undefined;
      return answer({ url, handle: attempts.add({ authorization, linkTo }) });
    } catch (error) {
      reportError("tailscale-idp: starting", error, ctx);
      return refuse(messages("unreachable"), 502);
    }
  };
}

function callbackRoute(attempts: Attempts): SignInRoute {
  return async (request, ctx) => {
    const body = await request.json(BODY_LIMIT);
    if (checkValue(CallbackBody, body) !== undefined)
      return refuse(messages("failed"), 400);
    const { search, handle } = body as Static<typeof CallbackBody>;
    const attempt = attempts.take(handle);
    if (attempt === undefined) return refuse(messages("failed"));
    const { authorization, linkTo } = attempt;
    if (linkTo !== undefined && linkTo !== personOf(ctx))
      return refuse(messages("signedOut"));

    try {
      const account = await accountOf(authorization, search);
      if (linkTo !== undefined) return await linkAccount(linkTo, account, ctx);
      const label = browserLabel(request.headers.get("user-agent"));
      return await signIn(account, label, ctx);
    } catch (error) {
      reportError("tailscale-idp: finishing", error, ctx);
      return refuse(failure(error));
    }
  };
}

function failure(error: unknown): string {
  return error instanceof AuthorizationResponseError
    ? messages("refused", error.error_description ?? error.error)
    : messages("failed");
}

function personOf(ctx: Ctx): PersonId | undefined {
  const principal = ctx.principal as PiRoamPrincipal | undefined;
  return principal?.kind === "person" ? principal.person : undefined;
}
