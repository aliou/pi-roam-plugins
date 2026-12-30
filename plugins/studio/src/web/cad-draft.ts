import { maxParameterEdits } from "../contract.ts";
import { type Project, type parameters, withParameter } from "../project.ts";

type Parameter = ReturnType<typeof parameters>[number];
export type ParameterEdit = Pick<Parameter, "file" | "name" | "value">;
export type CadInputs = Readonly<Record<string, string>>;
export const noInputs: CadInputs = {};

export function draftInputs(
  drafts: ReadonlyMap<string, CadInputs>,
  task: string,
  readOnly: boolean,
): CadInputs {
  return readOnly ? noInputs : (drafts.get(task) ?? noInputs);
}

export function withDraftInputs(
  drafts: ReadonlyMap<string, CadInputs>,
  task: string,
  inputs: CadInputs,
) {
  const next = new Map(drafts);
  if (Object.keys(inputs).length) next.set(task, inputs);
  else next.delete(task);
  return next;
}

export function parameterKey({ file, name }: Parameter) {
  return `${file}:${name}`;
}

export function cadDraft(
  project: Project,
  fields: readonly Parameter[],
  inputs: CadInputs,
) {
  const edits: ParameterEdit[] = [];
  for (const field of fields) {
    const raw = inputs[parameterKey(field)];
    if (raw === undefined) continue;
    const value = Number(raw);
    if (
      !raw.trim() ||
      !Number.isFinite(value) ||
      value < field.min ||
      value > field.max
    )
      return { kind: "invalid" as const, field };
    if (field.value !== value)
      edits.push({ file: field.file, name: field.name, value });
  }
  if (edits.length > maxParameterEdits)
    return { kind: "tooManyEdits" as const };
  const source = edits.reduce(
    (current, { file, name, value }) =>
      withParameter(current, file, name, value),
    project,
  );
  return { kind: "ready" as const, project: source, edits };
}
