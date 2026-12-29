import { studioPlugin } from "../../plugin.ts";
import type { WorkerReply } from "../cad-output.ts";
import { cadScript } from "../cad-route.generated.ts";

export function startWorker(
  receive: (reply: WorkerReply) => void,
  fail: (error: Error) => void,
) {
  const worker = new Worker(studioPlugin.route(cadScript), {
    name: "studio-cad",
  });
  worker.onmessage = ({ data }: MessageEvent<WorkerReply>) => receive(data);
  worker.onerror = (event) => {
    event.preventDefault();
    fail(new Error(event.message || "Unable to start the CAD worker."));
  };
  worker.onmessageerror = () => fail(new Error("Invalid CAD worker reply."));
  return worker;
}
