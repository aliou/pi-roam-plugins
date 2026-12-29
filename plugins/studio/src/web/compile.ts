import { compileProject } from "../compile-project.ts";
import { startWorker } from "./compile-worker.ts";

export const compile = compileProject.bind(undefined, startWorker);
