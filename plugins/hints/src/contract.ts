import {
  admin,
  arr,
  editor,
  lit,
  method,
  obj,
  oneOf,
  opt,
  Server,
  type Static,
  str,
  union,
  viewer,
  WorkspaceId,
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
export const SkillHint = obj({
  name: str(),
  description: str(),
  machine: MachineId,
  path: str(),
  source: str(),
});
export type SkillHint = Static<typeof SkillHint>;

export const CompletionProblem = oneOf("json", "skillsRoots", "pinned");
export type CompletionProblem = Static<typeof CompletionProblem>;

export const ScannedSkills = union([
  obj({ kind: lit("skills"), skills: arr(SkillHint) }),
  obj({ kind: lit("invalid"), why: CompletionProblem }),
]);
export type ScannedSkills = Static<typeof ScannedSkills>;

export const SkillScan = hintsPlugin.remote("skill-scan", {
  version: 1,
  params: { workspace: WorkspaceId, machine: MachineId },
  hostAddress: () => Server(),
  methods: {
    scan: method(obj({ "completion-file": str() }), ScannedSkills),
  },
});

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
