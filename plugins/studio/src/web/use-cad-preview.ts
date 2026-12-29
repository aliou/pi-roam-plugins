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

export function useCadPreview(project: Project) {
  const compile = useCompile();
  const fields = useMemo(() => parameters(project), [project]);
  const [inputs, setInputs] = useState<Inputs>({});
  const [state, setState] = useState<PreviewResult<Inputs, Preview>>({});
  const draft = useMemo(() => {
    try {
      return cadDraft(project, fields, inputs);
    } catch (error) {
      return { kind: "error" as const, detail: String(error) };
    }
  }, [fields, inputs, project]);
  useLayoutEffect(() => {
    if (draft.kind !== "ready") return;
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
      Object.keys(inputs).length ? 300 : 0,
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [compile, draft, inputs]);

  const valid = state.valid;
  const failed = state.failed?.inputs === inputs ? state.failed : undefined;
  const current = valid?.inputs === inputs;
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
    retry: () => setInputs((previous) => ({ ...previous })),
    reset: () => setInputs({}),
  };
}
