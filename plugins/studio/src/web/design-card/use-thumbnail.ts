import { type SessionId, withAbortSignal } from "@earendil-works/pi-roam/v1";
import {
  type Held,
  useAction,
  useHeld,
  useHost,
} from "@earendil-works/pi-roam/v1/web";
import { useEffect, useState } from "react";
import type { Library } from "../../contract.ts";
import { Frame } from "../../frame.ts";
import { readPlate } from "../../plate.ts";
import { readProject } from "../../project.ts";
import { useConnectedCompile } from "../compile.ts";
import type { RevisionTarget } from "../pane-route.ts";
import { captureThumbnail, type ThumbnailInput } from "./thumbnail-frame.ts";
import { createThumbnailQueue } from "./thumbnail-queue.ts";

const queues = new WeakMap<
  ReturnType<typeof useHost>,
  ReturnType<typeof createThumbnailQueue<ImageData>>
>();

export function useThumbnail({
  session,
  target: { artifact, task },
  read,
}: {
  session: SessionId;
  target: RevisionTarget;
  read: NonNullable<Held<typeof Library, readonly ["manifest"]>["can"]["read"]>;
}) {
  const host = useHost();
  const frame = useHeld(Frame, {}, []);
  const plain = frame.kind === "ready" ? frame.held.plain : undefined;
  const { overlap: address } = useAction(plain);
  const { overlap: source } = useAction(read);
  const compile = useConnectedCompile();
  const [image, setImage] = useState<ImageData | null>();

  useEffect(() => {
    if (!plain || !compile) return;
    const request = queues.get(host) ?? createThumbnailQueue<ImageData>();
    queues.set(host, request);
    const controller = new AbortController();
    const { signal } = controller;
    void request(
      JSON.stringify([session, artifact, task]),
      async (work) => {
        const saved = await source((ctx) =>
          read.source({ task }, withAbortSignal(work, ctx)),
        );
        if (saved.kind !== "done" || !saved.value.trim()) return null;
        const input = await thumbnailInput(saved.value, compile, work);
        work.throwIfAborted();
        const url = await address((ctx) =>
          plain.address({}, withAbortSignal(work, ctx)),
        );
        if (url.kind !== "done") return null;
        return captureThumbnail(url.value, input, work);
      },
      signal,
    ).then((result) => {
      if (!signal.aborted) setImage(result);
    });
    return () => controller.abort();
  }, [address, artifact, compile, host, plain, read, session, source, task]);

  return frame.kind === "failed" || frame.kind === "unavailable" ? null : image;
}

async function thumbnailInput(
  source: string,
  compile: NonNullable<ReturnType<typeof useConnectedCompile>>,
  signal: AbortSignal,
): Promise<ThumbnailInput> {
  signal.throwIfAborted();
  const project = readProject(source);
  if (project) {
    const { parts } = await compile(project, { signal });
    return { scene: "", parts };
  }
  return { scene: readPlate(source)?.source ?? source };
}
