import { Worker } from "node:worker_threads";
import type { WorkerReply } from "../cad-output.ts";
import { cadBundle } from "../cad-runtime.generated.ts";

const bootstrap = `
const { parentPort } = require("node:worker_threads");
globalThis.postMessage = (reply, options) => parentPort.postMessage(reply, options?.transfer);
parentPort.once("message", (data) => globalThis.onmessage({ data }));
`;

export function startWorker(
  receive: (reply: WorkerReply) => void,
  fail: (error: Error) => void,
) {
  const worker = new Worker(bootstrap + cadBundle, {
    eval: true,
    name: "studio-cad",
    env: {},
    execArgv: [],
    resourceLimits: { maxOldGenerationSizeMb: 128, stackSizeMb: 4 },
  });
  worker.once("message", receive);
  worker.on("error", fail);
  worker.once("messageerror", fail);
  worker.once("exit", () => fail(new Error("CAD worker exited.")));
  return worker;
}
