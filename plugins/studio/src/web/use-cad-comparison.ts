import { useLayoutEffect, useMemo, useState } from "react";
import type { CadPart } from "../cad-output.ts";
import {
  type CadComparison,
  type CadWipe,
  compileCadComparison,
} from "./cad-comparison.ts";
import type { useCompile } from "./compile.ts";

export function useCadComparison(
  pair: CadComparison | null,
  savedParts: CadPart[] | null,
  compile: ReturnType<typeof useCompile>,
) {
  const request = useMemo(
    () => (pair && savedParts ? { pair, savedParts, compile } : null),
    [pair, savedParts, compile],
  );
  const [result, setResult] = useState<{
    request: NonNullable<typeof request>;
    wipe: CadWipe | null;
  }>();

  useLayoutEffect(() => {
    if (!request) return;
    const { pair, savedParts, compile } = request;
    const controller = new AbortController();
    const { signal } = controller;
    void compileCadComparison(
      pair,
      {
        task: pair.right.row.task,
        project: pair.right.project,
        parts: savedParts,
      },
      compile,
      signal,
    ).then(
      (wipe) => {
        if (!signal.aborted) setResult({ request, wipe });
      },
      () => {
        if (!signal.aborted) setResult({ request, wipe: null });
      },
    );
    return () => controller.abort();
  }, [request]);

  return result?.request === request ? result.wipe : undefined;
}
