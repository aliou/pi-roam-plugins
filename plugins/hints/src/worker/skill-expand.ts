import type {
  Ctx,
  FacetSelf,
  PiRoamPrincipal,
} from "@earendil-works/pi-roam/v1";
import {
  type Availability,
  type ExpandAt,
  type Expanded,
  mentionExpander,
} from "@earendil-works/pi-roam/v1/worker/mentions";
import { SkillHintMention, type SkillSubject } from "../contract.ts";
import { skillFile } from "../skill-file.ts";

const READABLE: Availability = { kind: "readable" };
const UNAVAILABLE: Availability = { kind: "unavailable" };
const NOT_HERE =
  "the skill's file is not on the machine this conversation works on";
export function skillHintWorker(self: FacetSelf): void {
  mentionExpander(self, SkillHintMention, {
    ids: ({ name }) => [["name", name]],
    available: async (subject, at, ctx) => {
      const text = await skillText(subject, at, ctx);
      return text === undefined ? UNAVAILABLE : READABLE;
    },
    expand: async (subject, at, _budget, ctx) => {
      const text = await skillText(subject, at, ctx);
      return text === undefined
        ? { kind: "unavailable", reason: NOT_HERE }
        : hintOf(subject, text);
    },
  });
}
async function skillText(
  subject: SkillSubject,
  at: ExpandAt,
  ctx: Ctx<PiRoamPrincipal>,
): Promise<string | undefined> {
  const tools = await at.tools(ctx);
  if (tools === undefined) return undefined;
  const read = await tools.env.readTextFile(subject.path, ctx);
  return read.ok ? read.value : undefined;
}
export function hintOf(subject: SkillSubject, text: string): Expanded {
  const description = skillFile(text).description ?? subject.description;
  const lines = [
    `The person mentioned the skill "${subject.name}", which may be relevant (not certainly).`,
  ];
  if (description !== "") lines.push(description);
  lines.push("Read its SKILL.md if you think it helps; it is not loaded.");
  return {
    kind: "expanded",
    attributes: [["path", subject.path]],
    content: [{ type: "text", text: lines.join("\n") }],
  };
}
