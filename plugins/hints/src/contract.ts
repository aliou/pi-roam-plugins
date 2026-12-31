import {
  admin,
  editor,
  method,
  obj,
  opt,
  type Static,
  str,
  viewer,
} from "@earendil-works/pi-roam/v1";
import { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { defineMentionType } from "@earendil-works/pi-roam/v1/mentions";
import { hintsPlugin } from "../plugin.ts";
import { messages } from "./messages.ts";
export const DEFAULT_COMPLETION_FILE = "~/.pi/agent/settings/completion.json";
export const SkillSubject = obj({
  name: str({ min: 1, max: 200 }),
  description: str({ max: 4096 }),
  machine: MachineId,
  path: str({ min: 1, max: 4096 }),
});
export type SkillSubject = Static<typeof SkillSubject>;
export const SkillHintMention = defineMentionType(
  hintsPlugin.id("skill"),
  SkillSubject,
);
export const COMPLETION_FILE_READ = ["completion-file"] as const;

export const HintsKind = hintsPlugin.thing("hints", {
  version: 1,
  make: { atLeast: { people: editor, agents: admin } },
  override: true,
  state: { "completion-file": str() },
  methods: {
    set: method(obj({ "completion-file": str() })),
  },
  ticks: {
    read: {
      label: messages.message("tickRead"),
      gives: ["completion-file"],
      atLeast: viewer,
    },
    edit: {
      label: messages.message("tickEdit"),
      gives: ["read", "set"],
      atLeast: { people: editor, agents: admin },
    },
  },
  input: obj({ "completion-file": opt(str()) }),
  seed: { name: "Hints", input: {} },
});
