import assert from "node:assert/strict";
import { generateKeyPairSync, verify } from "node:crypto";
import { once } from "node:events";
import {
  createServer,
  type IncomingHttpHeaders,
  type ServerHttp2Stream,
} from "node:http2";
import { it } from "node:test";
import { apnsClient } from "../src/server/apns.ts";

it("retries throttling, reuses its signed JWT and expiration, reconnects after GOAWAY and stops on rejection", async (t) => {
  const { privateKey, publicKey } = generateKeyPairSync("ec", {
    namedCurve: "prime256v1",
    privateKeyEncoding: { type: "pkcs8", format: "pem" },
    publicKeyEncoding: { type: "spki", format: "pem" },
  });
  const server = createServer();
  const received: { auth: string; expiry: string; collapse: string }[] = [];
  let connections = 0;
  server.on("session", () => {
    connections++;
  });
  server.on(
    "stream",
    (stream: ServerHttp2Stream, headers: IncomingHttpHeaders) => {
      const auth = String(headers.authorization);
      const expiry = String(headers["apns-expiration"]);
      const collapse = String(headers["apns-collapse-id"]);
      received.push({ auth, expiry, collapse });
      stream.resume();
      switch (received.length) {
        case 1:
          stream.respond({ ":status": 429 });
          stream.end('{"reason":"TooManyRequests"}');
          break;
        case 2:
          stream.respond({ ":status": 200 });
          stream.end();
          stream.session?.goaway();
          break;
        default:
          stream.respond({ ":status": 410 });
          stream.end('{"reason":"Unregistered"}');
      }
    },
  );
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const origin = `http://127.0.0.1:${address.port}`;
  const client = apnsClient({ sandbox: origin, production: origin }, 5, 5_000);
  t.after(() => {
    client.close();
    return new Promise<void>((resolve) => server.close(() => resolve()));
  });
  const target = {
    token: "aa",
    topic: "test.example",
    environment: "sandbox",
  } as const;
  const credentials = {
    key: new TextEncoder().encode(privateKey),
    teamId: "TESTTEAM01",
    keyId: "TESTKEY001",
  };
  const signal = AbortSignal.timeout(8_000);
  const sent = await client.send(target, {}, "session", credentials, signal);
  assert.equal(sent, "sent");
  const rejectedResult = await client.send(
    target,
    {},
    "request",
    credentials,
    signal,
  );
  assert.equal(rejectedResult, "rejected");
  assert.equal(received.length, 3);
  assert.equal(connections, 2);
  const [first, retry, rejected] = received;
  assert.ok(first && retry && rejected);
  assert.ok(
    first.expiry === retry.expiry &&
      retry.collapse === "session" &&
      rejected.collapse === "request",
  );
  assert.ok(first.auth === retry.auth && first.auth === rejected.auth);
  const [header, claims, signature] = first.auth
    .slice("bearer ".length)
    .split(".");
  assert.ok(header && claims && signature);
  assert.ok(
    verify(
      "sha256",
      Buffer.from(`${header}.${claims}`),
      { key: publicKey, dsaEncoding: "ieee-p1363" },
      Buffer.from(signature, "base64url"),
    ),
  );
});

it("retries a silent APNs connection on a fresh socket", async (t) => {
  const { privateKey } = generateKeyPairSync("ec", {
    namedCurve: "prime256v1",
    privateKeyEncoding: { type: "pkcs8", format: "pem" },
  });
  const server = createServer();
  let connections = 0;
  let silentClosed = false;
  server.on("session", (session) => {
    connections++;
    if (connections === 1)
      session.once("close", () => {
        silentClosed = true;
      });
  });
  server.on("stream", (stream: ServerHttp2Stream) => {
    stream.resume();
    if (connections === 1) return;
    stream.respond({ ":status": 200 });
    stream.end();
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const origin = `http://127.0.0.1:${address.port}`;
  const client = apnsClient({ sandbox: origin, production: origin }, 5, 17_000);
  t.after(() => {
    client.close();
    return new Promise<void>((resolve) => server.close(() => resolve()));
  });
  const sent = await client.send(
    { token: "aa", topic: "test.example", environment: "sandbox" },
    {},
    "session",
    {
      key: new TextEncoder().encode(privateKey),
      teamId: "TESTTEAM01",
      keyId: "TESTKEY001",
    },
    AbortSignal.timeout(20_000),
  );
  assert.equal(sent, "sent");
  assert.equal(connections, 2);
  assert.equal(silentClosed, true);
});
