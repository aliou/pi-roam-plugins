import { compileProject } from "./compile-project.ts";
import { startWorker } from "./worker/compile-worker.ts";

export const compile = compileProject.bind(undefined, startWorker);
