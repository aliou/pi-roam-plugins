import type {
  ChangedFiles,
  Stack,
  VcsRange,
} from "@earendil-works/pi-roam/v1/vcs";

export function changedRange({ base, revisions }: Stack): VcsRange | undefined {
  const newest = revisions[0];
  const oldest = newest?.kind === "working" ? newest : revisions.at(-1);
  if (newest === undefined || oldest === undefined) return undefined;
  if (newest.kind === "commit" && base === null) return undefined;
  return { from: oldest.revision, to: newest.revision };
}

export function countChanges({ files, folders }: ChangedFiles) {
  return {
    files: folders.reduce((sum, folder) => sum + folder.files, files.length),
    additions: files.reduce((sum, file) => sum + file.additions, 0),
    deletions: files.reduce((sum, file) => sum + file.deletions, 0),
  };
}
