import { compile } from "../../../cad/index.ts";
import { validateOutput, type WorkerReply } from "./cad-output.ts";
import type { Project } from "./project.ts";

globalThis.onmessage = async ({ data }: MessageEvent<Project>) => {
  try {
    const result = await compile(data);
    const buffers = validateOutput(result);
    globalThis.postMessage({ result } satisfies WorkerReply, {
      transfer: buffers,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    globalThis.postMessage({
      error: message.slice(0, 1000),
    } satisfies WorkerReply);
  }
};
