import {
  admin,
  bool,
  listOf,
  method,
  obj,
  oneOf,
  opt,
  Server,
  type Static,
  str,
} from "@earendil-works/pi-roam/v1";
import { pushPlugin } from "../plugin.ts";
import { messages } from "./messages.ts";

export const Level = oneOf("all", "most", "needs-you", "off", "custom");
export const Environment = oneOf("sandbox", "production");
export const Events = obj({
  done: bool(),
  "needs-you": bool(),
  blocked: bool(),
  stopped: bool(),
});
export const PreferenceFields = {
  level: Level,
  events: Events,
  previews: bool(),
};
export const RegistrationFields = {
  device: str({ min: 1, max: 128 }),
  name: str({ min: 1, max: 128 }),
  topic: str({ min: 1, max: 255, pattern: "^[A-Za-z0-9.-]+$" }),
  environment: Environment,
};
export const Token = str({
  min: 2,
  max: 512,
  pattern: "^(?:[a-fA-F0-9]{2})+$",
});
export const Source = str({ min: 1, max: 64, pattern: "^[A-Za-z0-9-]+$" });
export const Device = obj({ ...RegistrationFields, ...PreferenceFields });
export type Device = Static<typeof Device>;

export const TestResult = oneOf(
  "sent",
  "not-configured",
  "no-device",
  "rejected",
  "failed",
);
export type TestResult = Static<typeof TestResult>;

export const Configure = obj({
  teamId: str({ pattern: "^[A-Z0-9]{10}$" }),
  keyId: str({ pattern: "^[A-Z0-9]{10}$" }),
  key: opt(str({ min: 1, max: 4096 })),
});

const SettingsState = {
  teamId: str(),
  keyId: str(),
  hasKey: bool(),
  lastError: str(),
};
export const SETTINGS_READ = [
  "teamId",
  "keyId",
  "hasKey",
  "lastError",
] as const;

export const PushSettingsKind = pushPlugin.thing("settings", {
  version: 1,
  make: { atLeast: admin, for: "people" },
  placeAtLeast: admin,
  override: true,
  input: obj({}),
  state: SettingsState,
  methods: {
    configure: method(Configure),
    sendTest: method(obj({}), TestResult),
  },
  ticks: {
    read: {
      label: messages.message("read"),
      for: "people",
      atLeast: admin,
      gives: [...SETTINGS_READ],
    },
    edit: {
      label: messages.message("edit"),
      for: "people",
      atLeast: admin,
      gives: ["read", "configure", "sendTest"],
    },
  },
});

export const MyDevices = pushPlugin.remote("my-devices", {
  version: 1,
  params: {},
  hostAddress: () => Server(),
  state: { configured: bool(), devices: listOf(Device) },
  methods: {
    register: method(
      obj({ ...RegistrationFields, token: Token, source: Source }),
    ),
    setPreferences: method(
      obj({ device: RegistrationFields.device, ...PreferenceFields }),
    ),
    unregister: method(obj({ device: RegistrationFields.device })),
    test: method(obj({ device: RegistrationFields.device }), TestResult),
  },
});
