import {
  appendedPath,
  arr,
  checkValue,
  map,
  obj,
  type Static,
  str,
  unknown,
} from "@earendil-works/pi-roam/v1";
import { DEFAULT_COMPLETION_FILE } from "./contract.ts";

const AnyObject = map(unknown());
const SkillsRoot = obj({
  path: str({ pattern: "\\S" }),
  label: str({ pattern: "\\S" }),
});
const Roots = arr(SkillsRoot);
const Pinned = arr(str({ pattern: "\\S" }));

export type SkillsRoot = { readonly path: string; readonly label: string };

export type CompletionConfig = {
  readonly roots: readonly SkillsRoot[];
  readonly pinned: readonly string[];
};

export type CompletionProblem = "json" | "skillsRoots" | "pinned";

export type ParsedCompletion =
  | { readonly kind: "config"; readonly config: CompletionConfig }
  | { readonly kind: "invalid"; readonly why: CompletionProblem };

export function completionPath(
  configured: string,
  home: string,
): string | undefined {
  const path = configured.trim();
  return expandHome(path === "" ? DEFAULT_COMPLETION_FILE : path, home);
}

export function expandHome(path: string, home: string): string | undefined {
  const trimmed = path.trim();
  if (trimmed === "~") return home;
  if (trimmed.startsWith("~/")) return appendedPath(home, trimmed.slice(2));
  if (trimmed.startsWith("/")) return trimmed;
  return appendedPath(home, trimmed);
}

export function parseCompletion(text: string): ParsedCompletion {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return { kind: "invalid", why: "json" };
  }
  if (checkValue(AnyObject, value) !== undefined)
    return { kind: "invalid", why: "json" };
  const file = value as Record<string, unknown>;
  const roots = file.skillsRoots;
  if (roots !== undefined && checkValue(Roots, roots) !== undefined)
    return { kind: "invalid", why: "skillsRoots" };
  const pinned = file.pinned;
  if (pinned !== undefined && checkValue(Pinned, pinned) !== undefined)
    return { kind: "invalid", why: "pinned" };
  return {
    kind: "config",
    config: {
      roots: ((roots ?? []) as readonly Static<typeof SkillsRoot>[]).map(
        ({ path, label }) => ({ path: path.trim(), label: label.trim() }),
      ),
      pinned: ((pinned ?? []) as readonly string[]).map((path) => path.trim()),
    },
  };
}
