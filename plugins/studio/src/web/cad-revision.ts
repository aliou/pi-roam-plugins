import type { Revision } from "../contract.ts";
import { type Project, parameters, readProject } from "../project.ts";
import { parameterKey } from "./cad-draft.ts";

export function displayedRevision(rows: readonly Revision[], task: string) {
  return task ? rows.find((row) => row.task === task) : rows.at(-1);
}

export function revisionChanges(previous: string, current: string) {
  if (previous === current) return { kind: "unchanged" } as const;
  try {
    const before = readProject(previous);
    const after = readProject(current);
    if (before && after) return projectChanges(before, after);
  } catch {
    return { kind: "source" } as const;
  }
  return { kind: "source" } as const;
}

function projectChanges(before: Project, after: Project) {
  const baseline = new Map(
    parameters(before).map((field) => [parameterKey(field), field]),
  );
  const edits = Map.groupBy(
    parameters(after).flatMap((field) => {
      const prior = baseline.get(parameterKey(field));
      return prior && prior.unit === field.unit && prior.value !== field.value
        ? [
            {
              file: field.file,
              name: field.name,
              label: field.label,
              unit: field.unit,
              before: prior.value,
              value: field.value,
            },
          ]
        : [];
    }),
    ({ file }) => file,
  );
  const files = [
    ...new Set([...Object.keys(before.files), ...Object.keys(after.files)]),
  ]
    .filter((name) => before.files[name] !== after.files[name])
    .map((name) => ({
      name,
      status: !Object.hasOwn(before.files, name)
        ? ("added" as const)
        : !Object.hasOwn(after.files, name)
          ? ("removed" as const)
          : ("changed" as const),
      edits: (edits.get(name) ?? []).map(({ file: _file, ...edit }) => edit),
    }));
  return {
    kind: "project" as const,
    entry: before.entry === after.entry ? "" : after.entry,
    files,
  };
}
