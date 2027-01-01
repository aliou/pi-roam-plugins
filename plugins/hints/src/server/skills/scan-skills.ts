import {
  appendedPath,
  arr,
  checkValue,
  lastName,
  map,
  parentPath,
  type Static,
  str,
  unknown,
} from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import {
  completionPath,
  expandHome,
  parseCompletion,
  type SkillsRoot,
} from "../../completion.ts";
import type { ScannedSkills, SkillHint } from "../../contract.ts";
import { skillFile } from "../../skill-file.ts";
import type { MachineFiles } from "./machine-files.ts";

const SKILL_FILE = "SKILL.md";
const PINNED_SOURCE = "pin";

type FoundSkill = Omit<SkillHint, "machine">;

export async function scanSkills(
  files: MachineFiles,
  machine: MachineId,
  home: string,
  configured: string,
): Promise<ScannedSkills> {
  const file = completionPath(configured, home);
  const text = file === undefined ? undefined : await files.read(file);
  if (text === undefined) return { kind: "skills", skills: [] };
  const parsed = parseCompletion(text);
  if (parsed.kind === "invalid") return parsed;
  const { pinned, roots } = parsed.config;
  const found = await Promise.all([
    ...pinned.map((path) =>
      skillIn(files, expandHome(path, home), PINNED_SOURCE),
    ),
    ...roots.map((root) => skillsUnder(files, root, home)),
  ]);
  const byName = new Map<string, SkillHint>();
  for (const skill of found.flat())
    if (!byName.has(skill.name)) byName.set(skill.name, { ...skill, machine });
  return { kind: "skills", skills: [...byName.values()] };
}

async function skillsUnder(
  files: MachineFiles,
  { path, label }: SkillsRoot,
  home: string,
): Promise<readonly FoundSkill[]> {
  const root = expandHome(path, home);
  if (root === undefined) return [];
  const names = await files.names(root);
  const visible = names.filter(
    (name) => !name.startsWith(".") && name !== "node_modules",
  );
  const found = await Promise.all(
    visible.map(async (name) => {
      const folder = appendedPath(root, name);
      const own = await skillIn(files, folder, label);
      return own.length > 0 ? own : declaredSkills(files, folder, label);
    }),
  );
  return found.flat();
}

async function skillIn(
  files: MachineFiles,
  folder: string | undefined,
  source: string,
): Promise<readonly FoundSkill[]> {
  if (folder === undefined) return [];
  const path = appendedPath(folder, SKILL_FILE);
  const text = path === undefined ? undefined : await files.read(path);
  if (path === undefined || text === undefined) return [];
  const { name, description } = skillFile(text);
  return [
    {
      name: name ?? lastName(folder),
      description: description ?? "",
      path,
      source,
    },
  ];
}

async function declaredSkills(
  files: MachineFiles,
  folder: string | undefined,
  source: string,
): Promise<readonly FoundSkill[]> {
  if (folder === undefined) return [];
  const manifest = appendedPath(folder, "package.json");
  const text = manifest === undefined ? undefined : await files.read(manifest);
  if (text === undefined) return [];
  const found = await Promise.all(
    manifestSkills(text).map((declared) => {
      const path = appendedPath(folder, declared);
      const isFile = path !== undefined && lastName(path) === SKILL_FILE;
      return skillIn(files, isFile ? parentPath(path) : path, source);
    }),
  );
  return found.flat();
}

const AnyObject = map(unknown());
const SkillPaths = arr(str());

function manifestSkills(text: string): Static<typeof SkillPaths> {
  const skills = field(field(parsedJson(text), "pi"), "skills");
  return checkValue(SkillPaths, skills) === undefined
    ? (skills as Static<typeof SkillPaths>)
    : [];
}

function parsedJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function field(value: unknown, name: string): unknown {
  return checkValue(AnyObject, value) === undefined
    ? (value as Static<typeof AnyObject>)[name]
    : undefined;
}
