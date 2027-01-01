import { rankLabel } from "@earendil-works/pi-roam/v1/mentions";
import {
  byRank,
  type SourceItem,
} from "@earendil-works/pi-roam/v1/web/mentions";
import type { SkillHint, SkillSubject } from "../contract.ts";

const DESCRIPTION_MIN = 50;
const ITEMS_MAX = 20;
export function matchingSkills(
  skills: readonly SkillHint[],
  query: string,
): readonly SourceItem<SkillSubject>[] {
  const found: SourceItem<SkillSubject>[] = [];
  for (const skill of skills) {
    const byDescription = rankLabel(query, skill.description);
    const score = Math.max(
      rankLabel(query, skill.name),
      byDescription >= DESCRIPTION_MIN ? byDescription / 2 : 0,
    );
    if (score <= 0) continue;
    found.push({
      key: `${skill.machine} ${skill.path}`,
      label: skill.name,
      hint: hintOf(skill),
      score,
      subject: {
        name: skill.name,
        description: skill.description,
        machine: skill.machine,
        path: skill.path,
      },
    });
  }
  return found.sort(byRank).slice(0, ITEMS_MAX);
}
function hintOf({ source, description }: SkillHint): string {
  const tagged = `[${source}]`;
  return description === "" ? tagged : `${tagged} ${description}`;
}
