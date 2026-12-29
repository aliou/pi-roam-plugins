import {
  type CadOutput,
  validateOutput,
  type WorkerReply,
} from "./cad-output.ts";
import { type Project, projectSource } from "./project.ts";

const timeoutMs = 15_000;
const maxWorkers = 3;
let active = 0;

export type StartWorker = (
  receive: (reply: WorkerReply) => void,
  fail: (error: Error) => void,
) => {
  postMessage(project: Project): void;
  terminate(): unknown;
};

export async function compileProject(
  startWorker: StartWorker,
  project: Project,
  { signal }: { signal?: AbortSignal } = {},
): Promise<CadOutput> {
  signal?.throwIfAborted();
  if (active >= maxWorkers) throw new Error("CAD compiler is busy.");
  const input = { entry: project.entry, files: { ...project.files } };
  projectSource(input);

  return new Promise((resolve, reject) => {
    const worker = startWorker(receive, fail);
    active++;
    const timer = setTimeout(
      () => fail(new Error("CAD compilation timed out.")),
      timeoutMs,
    );
    let finished = false;
    function finish(settle: () => void) {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      signal?.removeEventListener("abort", abort);
      void Promise.resolve(worker.terminate()).then(
        () => {
          active--;
          settle();
        },
        (error) => {
          active--;
          reject(error);
        },
      );
    }
    function fail(error: unknown) {
      finish(() => reject(error));
    }
    function abort() {
      fail(signal?.reason);
    }
    function receive(reply: WorkerReply) {
      finish(() => {
        try {
          if ("error" in reply) throw new Error(reply.error);
          validateOutput(reply.result);
          resolve(reply.result);
        } catch (error) {
          reject(error);
        }
      });
    }
    signal?.addEventListener("abort", abort, { once: true });
    try {
      worker.postMessage(input);
    } catch (error) {
      fail(error);
    }
  });
}
