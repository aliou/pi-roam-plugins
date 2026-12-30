import { useLayoutEffect, useMemo, useState } from "react";
import type { CadOutput } from "../cad-output.ts";
import { type Project, parameters } from "../project.ts";
import { type CadInputs, cadDraft, noInputs } from "./cad-draft.ts";
import type { useCompile } from "./compile.ts";
import { compilePreview, type PreviewResult } from "./preview-result.ts";

type Preview = {
  inputs: CadInputs;
  project: Project;
  output: CadOutput;
  modified: boolean;
};

export function useCadPreview(
  compile: ReturnType<typeof useCompile>,
  project: Project,
  inputs: CadInputs,
  shown: boolean,
) {
  const fields = useMemo(() => parameters(project), [project]);
  const draft = useMemo(() => {
    try {
      return cadDraft(project, fields, inputs);
    } catch (error) {
      return { kind: "error" as const, detail: String(error) };
    }
  }, [fields, inputs, project]);
  const changed = draft.kind === "ready" && draft.edits.length > 0;
  const published = usePreview(
    compile,
    shown ? project : undefined,
    noInputs,
    false,
  );
  const edited = usePreview(
    compile,
    shown && changed ? draft.project : undefined,
    inputs,
    true,
  );
  const usePublished = draft.kind === "ready" && !changed;
  const preview = usePublished ? published : edited;
  return {
    fields,
    draft,
    valid: preview.valid ?? published.valid,
    failed: preview.failed,
    current: preview.current,
    pending: draft.kind === "ready" && !preview.current && !preview.failed,
    retry: preview.retry,
    reset: edited.clear,
  };
}

function usePreview(
  compile: ReturnType<typeof useCompile>,
  project: Project | undefined,
  inputs: CadInputs,
  modified: boolean,
) {
  const request = useMemo(() => ({ compile, inputs }), [compile, inputs]);
  const [state, setState] = useState<PreviewResult<typeof request, Preview>>(
    {},
  );
  const current = state.valid?.inputs === inputs && project !== undefined;
  const failed = state.failed?.inputs === request ? state.failed : undefined;
  useLayoutEffect(() => {
    if (!project || current || failed) return;
    const controller = new AbortController();
    const { signal } = controller;
    const timer = setTimeout(
      () => {
        void compilePreview(
          request,
          signal,
          async () => ({
            inputs,
            project,
            output: await compile(project, { signal }),
            modified,
          }),
          setState,
        );
      },
      modified ? 300 : 0,
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [compile, current, failed, inputs, modified, project, request]);

  return {
    valid: state.valid,
    failed,
    current,
    clear: () => setState({}),
    retry: () => setState(({ valid }) => ({ valid })),
  };
}
