import {
  bool,
  type FacetHost,
  invalid,
  method,
  nul,
  obj,
  type PiRoamPrincipal,
  reportError,
  str,
  ThingId,
  union,
} from "@earendil-works/pi-roam/v1";
import { Secrets, withSecret } from "@earendil-works/pi-roam/v1/server/secrets";
import { tailscaleIdpPlugin } from "../../../plugin.ts";
import { ClientChange } from "../../contract.ts";
import { messages } from "../../messages.ts";
import { discover, issuerUrl } from "../oidc.ts";

const Client = obj({
  issuer: str(),
  clientId: str(),
  secret: str(),
  thing: union([ThingId, nul()]),
});

const NO_CLIENT = { issuer: "", clientId: "", secret: "", thing: null };

const ClientDocument = tailscaleIdpPlugin.document("client", {
  schema: Client,
  version: 1,
  persist: true,
  checkpointWhen: () => true,
  initial: () => NO_CLIENT,
});

export const ClientStore = tailscaleIdpPlugin.local("client-store", {
  version: 1,
  params: {},
  members: {
    client: obj({ issuer: str(), clientId: str(), hasSecret: bool() }),
    configure: method(obj({ thing: ThingId, change: ClientChange })),
    clear: method(obj({ thing: ThingId })),
    credentials: method(
      obj({}),
      union([
        nul(),
        obj({ issuer: str(), clientId: str(), clientSecret: str() }),
      ]),
    ),
  },
});

export function serveClientStore(host: FacetHost<PiRoamPrincipal>): void {
  host.serve(ClientStore, (_params, self) => {
    const stored = self.document(ClientDocument);
    const secrets = self.get(Secrets, {});
    return {
      client: self.derive([stored], ([{ issuer, clientId, secret }]) => ({
        issuer,
        clientId,
        hasSecret: secret !== "",
      })),
      configure: async ({ thing, change }, ctx) => {
        const url = issuerUrl(change.issuer);
        if (url === undefined)
          throw invalid("args", "tailscale-idp: not an issuer address", {
            message: messages.message("badIssuer"),
          });
        const current = stored.value;
        const issuer = url.href.replace(/\/$/, "");
        const { clientId, clientSecret } = change;
        if (clientSecret === undefined && current.secret === "")
          throw invalid("args", "tailscale-idp: no client secret", {
            message: messages.message("secretNeeded"),
          });
        if (clientSecret === undefined && current.issuer !== issuer)
          throw invalid("args", "tailscale-idp: another issuer", {
            message: messages.message("secretNeededForIssuer"),
          });
        try {
          await discover(issuer, clientId, clientSecret ?? "");
        } catch (error) {
          reportError("tailscale-idp: discovery", error, ctx);
          throw invalid("args", "tailscale-idp: discovery failed", {
            message: messages.message("unreachable"),
          });
        }
        const secret =
          clientSecret === undefined
            ? current.secret
            : await secrets.put(
                { thing, value: new TextEncoder().encode(clientSecret) },
                ctx,
              );
        await stored.change((draft) => {
          Object.assign(draft, { issuer, clientId, secret, thing });
        }, ctx);
        await secrets.keepOnly({ thing, tokens: [secret] }, ctx);
        return null;
      },
      clear: async ({ thing }, ctx) => {
        await stored.change((draft) => {
          if (draft.thing === thing) Object.assign(draft, NO_CLIENT);
        }, ctx);
        return null;
      },
      credentials: async (_args, ctx) => {
        const { issuer, clientId, secret, thing } = stored.value;
        if (thing === null) return null;
        const clientSecret = await withSecret(
          secrets,
          { thing, token: secret },
          (value) => new TextDecoder().decode(value),
          ctx,
        );
        return { issuer, clientId, clientSecret };
      },
    };
  });
}
