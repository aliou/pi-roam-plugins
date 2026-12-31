import { FilePane } from "@earendil-works/pi-roam/v1/web/files";
import type { OpenAt } from "@earendil-works/pi-roam/v1/web/mentions";
import type { SkillSubject } from "../contract.ts";

const PENDING = { pending: true } as const;
export function openSkill({ machine, path }: SkillSubject): OpenAt {
  return {
    kind: "side",
    show: (side) => side.open(FilePane, { machine, path }, PENDING),
  };
}
