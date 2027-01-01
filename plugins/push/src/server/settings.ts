import {
  bool,
  type FacetHost,
  invalid,
  method,
  nul,
  obj,
  opt,
  type PiRoamPrincipal,
  type Static,
  str,
  ThingId,
  union,
} from "@earendil-works/pi-roam/v1";
import { Secrets, withSecret } from "@earendil-works/pi-roam/v1/server/secrets";
import { pushPlugin } from "../../plugin.ts";
import { Configure, Device, TestResult, Token } from "../contract.ts";
import { type apnsClient, privateKey } from "./apns.ts";

const Stored = obj({
  teamId: str(),
  keyId: str(),
  token: str(),
  thing: union([ThingId, nul()]),
});
const Empty = { teamId: "", keyId: "", token: "", thing: null };
const Settings = pushPlugin.document("provider", {
  schema: Stored,
  version: 1,
  persist: true,
  checkpointWhen: () => true,
  initial: () => Empty,
});

export const Payload = obj({
  aps: obj({
    alert: obj({ title: str(), body: str() }),
    sound: str(),
    "thread-id": str(),
  }),
  roam: obj({
    event: str(),
    session: str(),
    request: opt(str()),
    source: str(),
  }),
});
export type Payload = Static<typeof Payload>;

export const Provider = pushPlugin.local("provider", {
  version: 1,
  params: {},
  members: {
    settings: obj({
      teamId: str(),
      keyId: str(),
      hasKey: bool(),
      lastError: str(),
    }),
    configure: method(obj({ thing: ThingId, change: Configure })),
    clear: method(obj({ thing: ThingId })),
    send: method(
      obj({ device: Device, token: Token, collapse: str(), payload: Payload }),
      TestResult,
    ),
  },
});

export function serveProvider(
  host: FacetHost<PiRoamPrincipal>,
  client: ReturnType<typeof apnsClient>,
) {
  host.serve(
    Provider,
    (_params, self) => {
      const stored = self.document(Settings);
      const secrets = self.get(Secrets, {});
      const hasKey = self.writable(false);
      const lastError = self.writable("");
      let writing = false;
      self.onLive(async (ctx) => {
        const current = stored.value;
        if (current.thing === null) return;
        const { thing, token } = current;
        const available = await withSecret(
          secrets,
          { thing, token },
          (key) => {
            privateKey(key);
            return true;
          },
          ctx,
        ).catch(() => false);
        if (stored.value.token !== token) return;
        hasKey.set(available);
        if (!available) lastError.set("The APNs key is unavailable.");
      });
      return {
        settings: self.derive(
          [stored, hasKey, lastError],
          ([{ teamId, keyId }, hasKey, lastError]) => ({
            teamId,
            keyId,
            hasKey,
            lastError,
          }),
        ),
        configure: async ({ thing, change: { teamId, keyId, key } }, ctx) => {
          if (writing)
            throw invalid("args", "A settings change is in progress.");
          writing = true;
          try {
            let { token } = stored.value;
            if (key !== undefined) {
              const value = new TextEncoder().encode(key);
              try {
                privateKey(value);
              } catch {
                value.fill(0);
                throw invalid("args", "Enter a P-256 APNs private key.");
              }
              try {
                token = await secrets.put({ thing, value }, ctx);
              } catch {
                throw invalid("args", "Could not save an APNs private key.");
              } finally {
                value.fill(0);
              }
            } else if (
              !hasKey.value ||
              stored.value.thing !== thing ||
              stored.value.teamId !== teamId ||
              stored.value.keyId !== keyId
            ) {
              throw invalid("args", "Enter the APNs private key.");
            }
            await stored.change(
              (draft) => Object.assign(draft, { teamId, keyId, token, thing }),
              ctx,
            );
            lastError.set("");
            hasKey.set(true);
            await secrets.keepOnly({ thing, tokens: [token] }, ctx);
            return null;
          } finally {
            writing = false;
          }
        },
        clear: async ({ thing }, ctx) => {
          if (stored.value.thing !== thing) return null;
          hasKey.set(false);
          lastError.set("");
          await stored.change((draft) => Object.assign(draft, Empty), ctx);
          return null;
        },
        send: async ({ device, token, payload, collapse }, ctx) => {
          const { teamId, keyId, token: secret, thing } = stored.value;
          if (thing === null || !hasKey.value) return "not-configured";
          const signal = ctx.abortSignal ?? new AbortController().signal;
          const result = await withSecret(
            secrets,
            { thing, token: secret },
            (key) =>
              client.send(
                { ...device, token },
                payload,
                collapse,
                { teamId, keyId, key },
                signal,
              ),
            ctx,
          ).catch(() => "unavailable" as const);
          if (stored.value.token !== secret || signal.aborted) return "failed";
          if (result === "unavailable") {
            hasKey.set(false);
            lastError.set("The APNs key is unavailable.");
            return "not-configured";
          }
          if (result === "failed")
            lastError.set("APNs did not accept the notification.");
          if (result === "sent") lastError.set("");
          return result;
        },
      };
    },
    { untraced: true },
  );
}
