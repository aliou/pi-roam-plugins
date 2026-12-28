import { createHash, randomBytes } from "node:crypto";
import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import type { AddressInfo } from "node:net";
import { text } from "node:stream/consumers";
import { exportJWK, generateKeyPair, SignJWT } from "jose";

export const CLIENT = { clientId: "client-1", clientSecret: "secret-1" };

type User = { readonly id: number; readonly login: string };
type Code = {
  readonly nonce: string;
  readonly challenge: string;
  readonly redirectUri: string;
  readonly user: User;
};

export async function startIdp() {
  const keys = await generateKeyPair("RS256");
  const forged = await generateKeyPair("RS256");
  const publicKey = await exportJWK(keys.publicKey);
  const jwk = {
    ...publicKey,
    kid: "1",
    alg: "RS256",
    use: "sig",
  };
  const codes = new Map<string, Code>();
  const idp = {
    issuer: "",
    user: { id: 1, login: "ada@example.com" } as User,
    tagged: false,
    redirectUri: "",
    signature: "own" as "own" | "forged",
    nonce: "asked" as "asked" | "other",
    close: () => server.close(),
  };
  const json = (response: ServerResponse, value: unknown, status = 200) => {
    response.writeHead(status, { "content-type": "application/json" });
    response.end(JSON.stringify(value));
  };
  const authorize = (url: URL, response: ServerResponse) => {
    const query = url.searchParams;
    const redirectUri = query.get("redirect_uri") ?? "";
    if (redirectUri !== idp.redirectUri)
      return json(response, { error: "invalid_request" }, 400);
    const back = new URL(redirectUri);
    back.searchParams.set("state", query.get("state") ?? "");
    if (idp.tagged) {
      back.searchParams.set("error", "access_denied");
      back.searchParams.set("error_description", "tagged node");
    } else {
      const code = randomBytes(16).toString("hex");
      codes.set(code, {
        nonce: query.get("nonce") ?? "",
        challenge: query.get("code_challenge") ?? "",
        redirectUri,
        user: idp.user,
      });
      back.searchParams.set("code", code);
    }
    response.writeHead(302, { location: back.href }).end();
  };
  const token = async (request: IncomingMessage, response: ServerResponse) => {
    const body = await text(request);
    const form = new URLSearchParams(body);
    const code = codes.get(form.get("code") ?? "");
    codes.delete(form.get("code") ?? "");
    const challenge = createHash("sha256")
      .update(form.get("code_verifier") ?? "")
      .digest("base64url");
    const accepted =
      code !== undefined &&
      code.challenge === challenge &&
      code.redirectUri === form.get("redirect_uri") &&
      form.get("client_id") === CLIENT.clientId &&
      form.get("client_secret") === CLIENT.clientSecret;
    if (!accepted) return json(response, { error: "invalid_grant" }, 400);
    const idToken = await new SignJWT({
      nonce: idp.nonce === "asked" ? code.nonce : "other",
      email: code.user.login,
    })
      .setProtectedHeader({ alg: "RS256", kid: "1", typ: "JWT" })
      .setIssuer(idp.issuer)
      .setSubject(`userid:${code.user.id}`)
      .setAudience([CLIENT.clientId])
      .setIssuedAt()
      .setExpirationTime("5m")
      .sign(idp.signature === "own" ? keys.privateKey : forged.privateKey);
    json(response, {
      id_token: idToken,
      token_type: "Bearer",
      access_token: "access",
      expires_in: 300,
    });
  };
  const server = createServer((request, response) => {
    const url = new URL(request.url ?? "/", idp.issuer);
    switch (url.pathname) {
      case "/.well-known/openid-configuration":
        return json(response, {
          issuer: idp.issuer,
          authorization_endpoint: `${idp.issuer}/authorize`,
          token_endpoint: `${idp.issuer}/token`,
          jwks_uri: `${idp.issuer}/.well-known/jwks.json`,
          response_types_supported: ["id_token", "code"],
          subject_types_supported: ["public"],
          id_token_signing_alg_values_supported: ["RS256"],
          code_challenge_methods_supported: ["plain", "S256"],
        });
      case "/.well-known/jwks.json":
        return json(response, { keys: [jwk] });
      case "/authorize":
        return authorize(url, response);
      case "/token":
        return void token(request, response);
      default:
        return json(response, {}, 404);
    }
  });
  await new Promise<void>((resolve) =>
    server.listen(0, "127.0.0.1", () => resolve()),
  );
  const { port } = server.address() as AddressInfo;
  idp.issuer = `http://127.0.0.1:${port}`;
  return idp;
}
