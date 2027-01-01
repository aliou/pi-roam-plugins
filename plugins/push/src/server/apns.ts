import { createHash, createPrivateKey, sign } from "node:crypto";
import { type ClientHttp2Session, connect } from "node:http2";
import { setTimeout as delay } from "node:timers/promises";
import { checkValue, int, obj, opt, str } from "@earendil-works/pi-roam/v1";
import type { Device } from "../contract.ts";

type Target = Pick<Device, "topic" | "environment"> & { token: string };
type Credentials = { teamId: string; keyId: string; key: Uint8Array };
type Origins = Record<Target["environment"], string>;
type Result = "sent" | "rejected" | "failed";

export const APNS_ORIGINS: Origins = {
  sandbox: "https://api.sandbox.push.apple.com",
  production: "https://api.push.apple.com",
};

export function privateKey(key: Uint8Array) {
  const parsed = createPrivateKey(
    Buffer.from(key.buffer, key.byteOffset, key.byteLength),
  );
  if (parsed.asymmetricKeyDetails?.namedCurve !== "prime256v1") {
    throw new Error("Expected a P-256 private key");
  }
  return parsed;
}

function base64(value: object) {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

const ErrorResponse = obj({ reason: str(), timestamp: opt(int()) });

function reasonOf(body: string): string {
  try {
    const response = JSON.parse(body);
    return checkValue(ErrorResponse, response) === undefined
      ? response.reason
      : "";
  } catch {
    return "";
  }
}

export function apnsClient(
  origins: Origins,
  retryMs: number,
  retryBudget: number,
) {
  const sessions = new Map<Target["environment"], ClientHttp2Session>();
  let cached = { identity: "", token: "", issued: 0 };

  function close() {
    for (const session of sessions.values()) session.destroy();
    sessions.clear();
    cached = { identity: "", token: "", issued: 0 };
  }

  function connection(environment: Target["environment"]) {
    const open = sessions.get(environment);
    if (open && !open.closed && !open.destroyed) return open;
    const session = connect(origins[environment]);
    sessions.set(environment, session);
    const forget = () => {
      if (sessions.get(environment) === session) sessions.delete(environment);
    };
    session.once("goaway", () => {
      forget();
      session.close();
    });
    session.once("error", forget);
    session.once("close", forget);
    return session;
  }

  function authorization({ teamId, keyId, key }: Credentials, now: number) {
    const identity = createHash("sha256")
      .update(key)
      .update(teamId)
      .update(keyId)
      .digest("hex");
    if (cached.identity !== identity || now - cached.issued >= 40 * 60) {
      const unsigned = `${base64({ alg: "ES256", kid: keyId })}.${base64({ iss: teamId, iat: now })}`;
      const signature = sign("sha256", Buffer.from(unsigned), {
        key: privateKey(key),
        dsaEncoding: "ieee-p1363",
      });
      cached = {
        identity,
        token: `${unsigned}.${signature.toString("base64url")}`,
        issued: now,
      };
    }
    return `bearer ${cached.token}`;
  }

  function post(
    session: ClientHttp2Session,
    target: Target,
    body: string,
    collapse: string,
    expiration: number,
    auth: string,
    signal: AbortSignal,
  ) {
    return new Promise<{ status: number; reason: string }>(
      (resolve, reject) => {
        const stream = session.request(
          {
            ":method": "POST",
            ":path": `/3/device/${target.token}`,
            authorization: auth,
            "apns-topic": target.topic,
            "apns-push-type": "alert",
            "apns-priority": "10",
            "apns-expiration": String(expiration),
            "apns-collapse-id": collapse,
          },
          { signal },
        );
        let status = 0;
        let response = "";
        stream.setEncoding("utf8");
        stream.on("response", (headers) => {
          status = Number(headers[":status"]);
        });
        stream.on("data", (part: string) => {
          if (response.length < 4096) response += part;
        });
        stream.once("error", reject);
        stream.once("close", () => reject(new Error("Push stream closed")));
        stream.once("end", () =>
          resolve({ status, reason: reasonOf(response) }),
        );
        stream.end(body);
      },
    );
  }

  async function send(
    target: Target,
    payload: object,
    key: string,
    credentials: Credentials,
    signal: AbortSignal,
  ): Promise<Result> {
    const body = JSON.stringify(payload);
    if (Buffer.byteLength(body) > 4096) return "failed";
    const collapse =
      Buffer.byteLength(key) <= 64
        ? key
        : createHash("sha256").update(key).digest("hex");
    const expiration = Math.floor(Date.now() / 1000) + 3600;
    const budget = AbortSignal.any([signal, AbortSignal.timeout(retryBudget)]);
    let wait = retryMs;
    try {
      while (!budget.aborted) {
        const auth = authorization(credentials, Math.floor(Date.now() / 1000));
        const attempt = AbortSignal.any([budget, AbortSignal.timeout(15_000)]);
        const session = connection(target.environment);
        const { status, reason } = await post(
          session,
          target,
          body,
          collapse,
          expiration,
          auth,
          attempt,
        ).catch(() => ({ status: 0, reason: "" }));
        if (
          status === 0 &&
          !signal.aborted &&
          sessions.get(target.environment) === session
        ) {
          sessions.delete(target.environment);
          session.destroy();
        }
        if (status === 200) return "sent";
        if (status === 410 || (status === 400 && reason === "BadDeviceToken"))
          return "rejected";
        if (status === 403 && reason === "ExpiredProviderToken")
          cached.issued = 0;
        else if (status !== 0 && status !== 429 && status < 500)
          return "failed";
        await delay(wait, undefined, { signal: budget });
        wait = Math.min(wait * 2, 60_000);
      }
    } catch {
      return "failed";
    }
    return "failed";
  }

  return { send, close };
}
