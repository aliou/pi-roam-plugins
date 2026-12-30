import { withAbortSignal } from "@earendil-works/pi-roam/v1";
import { useAction, useHeld } from "@earendil-works/pi-roam/v1/web";
import { useCallback } from "react";
import { CadWorkerUrl } from "../cad-worker-url.ts";
import { compileProject } from "../compile-project.ts";
import type { Project } from "../project.ts";
import { startWorker } from "./compile-worker.ts";

export function useCompile() {
  return useConnectedCompile() ?? disconnected;
}

async function disconnected(): Promise<never> {
  throw new Error("CAD compiler is not connected.");
}

export function useConnectedCompile() {
  const held = useHeld(CadWorkerUrl, {}, []);
  const plain = held.kind === "ready" ? held.held.plain : undefined;
  const { overlap } = useAction(plain);

  const compile = useCallback(
    async (project: Project, { signal }: { signal?: AbortSignal } = {}) => {
      signal?.throwIfAborted();
      if (!plain) throw new Error("CAD compiler is not connected.");
      const signed = await overlap((ctx) =>
        plain.address({}, signal ? withAbortSignal(signal, ctx) : ctx),
      );
      signal?.throwIfAborted();
      if (signed.kind === "failed") throw new Error(signed.error);
      return compileProject(
        startWorker.bind(undefined, signed.value),
        project,
        { signal },
      );
    },
    [overlap, plain],
  );
  return plain ? compile : undefined;
}
