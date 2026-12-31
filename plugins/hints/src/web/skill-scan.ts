import {
  appendedPath,
  arr,
  type Context,
  checkValue,
  lastName,
  obj,
  opt,
  parentPath,
  type Reference,
  type Static,
  str,
} from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import type { Files, FilesCompleted } from "@earendil-works/pi-roam/v1/files";
import { rankLabel } from "@earendil-works/pi-roam/v1/mentions";
import { messageOf } from "@earendil-works/pi-roam/v1/web";
import type { SourceItem } from "@earendil-works/pi-roam/v1/web/mentions";
import {
  type CompletionProblem,
  completionPath,
  expandHome,
  parseCompletion,
} from "../completion.ts";
import type { SkillSubject } from "../contract.ts";
import { skillFile } from "../skill-file.ts";
export type SkillFiles = Pick<
  Reference<typeof Files>,
  "read" | "complete" | "entry"
>;
export type SkillHint = {
  readonly name: string;
  readonly description: string;
  readonly machine: MachineId;
  readonly path: string;
  readonly source: string;
};
export type ScanProblem = CompletionProblem | "tooLarge";
export type ScannedSkills =
  | { readonly kind: "skills"; readonly skills: readonly SkillHint[] }
  | { readonly kind: "invalid"; readonly why: ScanProblem };
export async function scanSkills(
  files: SkillFiles,
  machine: MachineId,
  home: string,
  configured: string,
  context: Context,
): Promise<ScannedSkills> {
  const file = completionPath(configured, home);
  if (file === undefined) return { kind: "skills", skills: [] };
  const text = await readText(files, file, context);
  if (text === TOO_LARGE) return { kind: "invalid", why: "tooLarge" };
  if (text === undefined) return { kind: "skills", skills: [] };
  const parsed = parseCompletion(text);
  if (parsed.kind === "invalid") return { kind: "invalid", why: parsed.why };
  const skills: SkillHint[] = [];
  const seen = new Set<string>();
  const add = (path: string, source: string, name: string, body: string) => {
    const front = skillFile(body);
    const skill = front.name ?? name;
    if (skill === "" || seen.has(skill)) return;
    seen.add(skill);
    skills.push({
      name: skill,
      description: front.description ?? "",
      machine,
      path,
      source,
    });
  };
  for (const pinned of parsed.config.pinned) {
    const dir = expandHome(pinned, home);
    const path = dir === undefined ? undefined : appendedPath(dir, "SKILL.md");
    if (dir === undefined || path === undefined) continue;
    const body = await readText(files, path, context);
    if (typeof body === "string") add(path, "pin", lastName(dir), body);
  }
  for (const root of parsed.config.roots) {
    const folder = expandHome(root.path, home);
    if (folder === undefined) continue;
    for (const { dir, name } of await listFolders(files, folder, context)) {
      if (name.startsWith(".") || name === "node_modules") continue;
      const own = appendedPath(dir, "SKILL.md");
      if (own !== undefined) {
        const body = await readText(files, own, context);
        if (typeof body === "string") {
          add(own, root.label, name, body);
          continue;
        }
      }
      for (const declared of await readManifest(files, dir, context)) {
        const subDir = appendedPath(dir, declared);
        const subPath =
          subDir === undefined ? undefined : appendedPath(subDir, "SKILL.md");
        if (subDir === undefined || subPath === undefined) continue;
        const subBody = await readText(files, subPath, context);
        if (typeof subBody === "string")
          add(subPath, root.label, lastName(subDir), subBody);
      }
    }
  }
  return { kind: "skills", skills };
}
type Folder = { readonly dir: string; readonly name: string };
async function listFolders(
  files: SkillFiles,
  root: string,
  context: Context,
): Promise<readonly Folder[]> {
  let found: FilesCompleted;
  try {
    found = await files.complete({ folder: root, prefix: "" }, context);
  } catch (error) {
    if (namesNothing(error)) return [];
    throw error;
  }
  const folders: Folder[] = [];
  for (const entry of found.entries) {
    if (entry.kind !== "directory") continue;
    const dir = entry.placed ?? appendedPath(found.folder, entry.name);
    if (dir !== undefined) folders.push({ dir, name: entry.name });
  }
  return folders;
}
const FILES_MESSAGES = "pi.files";
const ABSENT: ReadonlySet<string> = new Set(["notFound", "notFolder"]);
function namesNothing(error: unknown): boolean {
  const message = messageOf(error);
  return (
    message !== undefined &&
    message.namespace === FILES_MESSAGES &&
    ABSENT.has(message.key)
  );
}
async function readManifest(
  files: SkillFiles,
  dir: string,
  context: Context,
): Promise<readonly string[]> {
  const path = appendedPath(dir, "package.json");
  const body =
    path === undefined ? undefined : await readText(files, path, context);
  if (typeof body !== "string") return [];
  let value: unknown;
  try {
    value = JSON.parse(body);
  } catch {
    return [];
  }
  if (checkValue(ManifestSchema, value) !== undefined) return [];
  const manifest = value as Manifest;
  return manifest.pi?.skills ?? [];
}

const ManifestSchema = obj({
  pi: opt(obj({ skills: opt(arr(str())) })),
});

type Manifest = Static<typeof ManifestSchema>;
const TOO_LARGE = Symbol("tooLarge");

async function readText(
  files: SkillFiles,
  path: string,
  context: Context,
): Promise<string | undefined | typeof TOO_LARGE> {
  const folder = parentPath(path);
  if (folder === undefined) return undefined;
  const found = await files.entry({ folder, name: lastName(path) }, context);
  if (found.kind === "absent" || found.entry.kind === "directory")
    return undefined;
  const content = await files.read({ path }, context);
  return content.kind === "text" ? content.text : TOO_LARGE;
}
const DESCRIPTION_MIN = 50;
const ITEMS_MAX = 20;
export function matchingSkills(
  skills: readonly SkillHint[],
  query: string,
): readonly SourceItem<SkillSubject>[] {
  const found: {
    readonly score: number;
    readonly item: SourceItem<SkillSubject>;
  }[] = [];
  for (const skill of skills) {
    const byDescription = rankLabel(query, skill.description);
    const score = Math.max(
      rankLabel(query, skill.name),
      byDescription >= DESCRIPTION_MIN ? byDescription : 0,
    );
    if (score <= 0) continue;
    found.push({
      score,
      item: {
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
      },
    });
  }
  return found
    .sort((a, b) => b.score - a.score)
    .slice(0, ITEMS_MAX)
    .map(({ item }) => item);
}
function hintOf({ source, description }: SkillHint): string {
  const tagged = `[${source}]`;
  return description === "" ? tagged : `${tagged} ${description}`;
}
