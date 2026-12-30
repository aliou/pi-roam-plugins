import { useLayoutEffect, useMemo, useState } from "react";
import type { CadOutput } from "../cad-output.ts";
import { type Project, parameters } from "../project.ts";
import { cadDraft } from "./cad-draft.ts";
import { useCompile } from "./compile.ts";
import { compilePreview, type PreviewResult } from "./preview-result.ts";

type Inputs = Readonly<Record<string, string>>;
type Preview = {
  inputs: Inputs;
  project: Project;
  output: CadOutput;
  modified: boolean;
};
const noInputs: Inputs = {};

export function useCadPreview(project: Project, readOnly: boolean) {
  const compile = useCompile();
  const fields = useMemo(() => parameters(project), [project]);
  const [edits, setInputs] = useState<Inputs>(noInputs);
  const [published, setPublished] = useState<Inputs>(noInputs);
  const [draftState, setDraftState] = useState<PreviewResult<Inputs, Preview>>(
    {},
  );
  const [publishedState, setPublishedState] = useState<
    PreviewResult<Inputs, Preview>
  >({});
  const usePublished = readOnly || !Object.keys(edits).length;
  const inputs = usePublished ? published : edits;
  const state = usePublished ? publishedState : draftState;
  const setState = usePublished ? setPublishedState : setDraftState;
  const current = state.valid?.inputs === inputs;
  const draft = useMemo(() => {
    try {
      return cadDraft(project, fields, inputs);
    } catch (error) {
      return { kind: "error" as const, detail: String(error) };
    }
  }, [fields, inputs, project]);
  useLayoutEffect(() => {
    if (draft.kind !== "ready" || current) return;
    const controller = new AbortController();
    const { signal } = controller;
    const timer = setTimeout(
      () => {
        void compilePreview(
          inputs,
          signal,
          async () => ({
            inputs,
            project: draft.project,
            output: await compile(draft.project, { signal }),
            modified: draft.edits.length > 0,
          }),
          setState,
        );
      },
      usePublished ? 0 : 300,
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [compile, current, draft, inputs, setState, usePublished]);

  const valid = state.valid ?? publishedState.valid;
  const failed = state.failed?.inputs === inputs ? state.failed : undefined;
  return {
    fields,
    inputs,
    draft,
    valid,
    failed,
    current,
    pending: draft.kind === "ready" && !current && !failed,
    change: (key: string, value: string) =>
      setInputs((previous) => ({ ...previous, [key]: value })),
    retry: () =>
      (usePublished ? setPublished : setInputs)((previous) => ({
        ...previous,
      })),
    reset: () => {
      setInputs(noInputs);
      setDraftState({});
    },
  };
}
