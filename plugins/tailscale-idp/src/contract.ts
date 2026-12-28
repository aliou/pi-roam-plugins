import {
  admin,
  bool,
  lit,
  method,
  obj,
  opt,
  Server,
  type Static,
  str,
  union,
  viewer,
  whileFollowed,
} from "@earendil-works/pi-roam/v1";
import { tailscaleIdpPlugin } from "../plugin.ts";
import { messages } from "./messages.ts";

export const PROVIDER = "tailscale";
export const ROUTE = `/_pi-roam/sign-in/${PROVIDER}/`;

export const ClientChange = obj({
  issuer: str({ min: 1, max: 500 }),
  clientId: str({ min: 1, max: 500 }),
  clientSecret: opt(str({ min: 1, max: 1000 })),
});

export const SettingsKind = tailscaleIdpPlugin.thing("settings", {
  version: 1,
  make: { atLeast: admin, for: "people" },
  placeAtLeast: admin,
  override: true,
  input: obj({}),
  state: { issuer: str(), clientId: str(), hasSecret: bool() },
  methods: { configure: method(ClientChange) },
  ticks: {
    read: {
      label: messages.message("tickRead"),
      for: "people",
      gives: ["issuer", "clientId", "hasSecret"],
      atLeast: viewer,
    },
    edit: {
      label: messages.message("tickEdit"),
      for: "people",
      gives: ["read", "configure"],
      atLeast: admin,
    },
  },
});

const Link = union([
  obj({ kind: lit("not-configured") }),
  obj({ kind: lit("none") }),
  obj({ kind: lit("linked"), account: str() }),
]);

export type Link = Static<typeof Link>;

export const MyLink = tailscaleIdpPlugin.remote("my-link", {
  version: 1,
  params: {},
  hostAddress: () => Server(),
  state: { link: whileFollowed(Link) },
  methods: { unlink: method() },
});
