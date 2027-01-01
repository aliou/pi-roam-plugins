import type { Context } from "@earendil-works/pi-roam/v1";
import type { FileError, Result } from "@earendil-works/pi-roam/v1/server";
import type { MachineHost } from "@earendil-works/pi-roam/v1/server/environments";
import {
  inFolders,
  type PlaceReach,
} from "@earendil-works/pi-roam/v1/server/files";

export type MachineFiles = {
  readonly read: (path: string) => Promise<string | undefined>;
  readonly names: (folder: string) => Promise<readonly string[]>;
};

export function machineFiles(
  { env }: MachineHost,
  reach: Exclude<PlaceReach, { readonly kind: "none" }>,
  context: Context,
): MachineFiles {
  const placed = async (path: string) => {
    const resolved = await env.canonicalPath(path, context);
    const real = present(resolved);
    if (real === undefined || reach.kind === "use") return real;
    return inFolders(reach.folders, real) ? real : undefined;
  };
  return {
    read: async (path) => {
      const real = await placed(path);
      if (real === undefined) return undefined;
      const text = await env.readTextFile(real, context);
      return present(text);
    },
    names: async (folder) => {
      const real = await placed(folder);
      if (real === undefined) return [];
      const entries = await env.listDir(real, context);
      return (present(entries) ?? []).map(({ name }) => name);
    },
  };
}

const ABSENT: ReadonlySet<FileError["code"]> = new Set([
  "not_found",
  "not_directory",
  "is_directory",
  "permission_denied",
]);

function present<T>(result: Result<T, FileError>): T | undefined {
  if (result.ok) return result.value;
  if (ABSENT.has(result.error.code)) return undefined;
  throw result.error;
}
