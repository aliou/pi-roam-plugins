import { useLayoutEffect, useState } from "react";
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
  const [result, setResult] = useState<{
    pair: CadComparison;
    savedParts: CadPart[];
    wipe: CadWipe | null;
  }>();

  useLayoutEffect(() => {
    if (!pair || !savedParts) return;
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
        if (!signal.aborted) setResult({ pair, savedParts, wipe });
      },
      () => {
        if (!signal.aborted) setResult({ pair, savedParts, wipe: null });
      },
    );
    return () => controller.abort();
  }, [pair, savedParts, compile]);

  if (!pair || result?.pair !== pair || result.savedParts !== savedParts)
    return undefined;
  return result.wipe;
}
