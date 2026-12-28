import {
  allowInsecureRequests,
  authorizationCodeGrant,
  buildAuthorizationUrl,
  type Configuration,
  calculatePKCECodeChallenge,
  discovery,
  enableNonRepudiationChecks,
  randomNonce,
  randomPKCECodeVerifier,
  randomState,
} from "openid-client";

const REQUEST_TIMEOUT_SECONDS = 10;
const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);

export type Authorization = {
  readonly configuration: Configuration;
  readonly issuer: string;
  readonly redirectUri: string;
  readonly verifier: string;
  readonly state: string;
  readonly nonce: string;
};

export type Account = {
  readonly issuer: string;
  readonly subject: string;
  readonly account: string;
};

export function issuerUrl(text: string): URL | undefined {
  const url = URL.parse(text.trim());
  if (url === null || url.search !== "" || url.hash !== "") return undefined;
  if (url.protocol === "https:") return url;
  return url.protocol === "http:" && LOOPBACK.has(url.hostname)
    ? url
    : undefined;
}

export function discover(
  issuer: string,
  clientId: string,
  clientSecret: string,
): Promise<Configuration> {
  const url = new URL(issuer);
  return discovery(url, clientId, clientSecret, undefined, {
    timeout: REQUEST_TIMEOUT_SECONDS,
    execute: [
      enableNonRepudiationChecks,
      ...(url.protocol === "http:" ? [allowInsecureRequests] : []),
    ],
  });
}

export async function authorize(
  client: {
    readonly issuer: string;
    readonly clientId: string;
    readonly clientSecret: string;
  },
  redirectUri: string,
): Promise<{ readonly url: string; readonly authorization: Authorization }> {
  const configuration = await discover(
    client.issuer,
    client.clientId,
    client.clientSecret,
  );
  const verifier = randomPKCECodeVerifier();
  const state = randomState();
  const nonce = randomNonce();
  const url = buildAuthorizationUrl(configuration, {
    redirect_uri: redirectUri,
    scope: "openid email",
    code_challenge: await calculatePKCECodeChallenge(verifier),
    code_challenge_method: "S256",
    state,
    nonce,
  });
  return {
    url: url.href,
    authorization: {
      configuration,
      issuer: client.issuer,
      redirectUri,
      verifier,
      state,
      nonce,
    },
  };
}

export async function accountOf(
  authorization: Authorization,
  search: string,
): Promise<Account> {
  const callback = new URL(authorization.redirectUri);
  callback.search = search;
  const tokens = await authorizationCodeGrant(
    authorization.configuration,
    callback,
    {
      pkceCodeVerifier: authorization.verifier,
      expectedState: authorization.state,
      expectedNonce: authorization.nonce,
      idTokenExpected: true,
    },
  );
  const claims = tokens.claims();
  if (claims === undefined) throw new Error("tailscale-idp: no ID token");
  return {
    issuer: authorization.issuer,
    subject: claims.sub,
    account: typeof claims.email === "string" ? claims.email : claims.sub,
  };
}
