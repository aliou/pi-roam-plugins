import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { NodeExecutionEnv } from "@earendil-works/pi-roam/v1/worker";

export class TempExecutionEnv extends NodeExecutionEnv {
  constructor() {
    super({ cwd: mkdtempSync(join(tmpdir(), "session-env-")) });
  }

  [Symbol.dispose](): void {
    rmSync(this.cwd, { recursive: true, force: true });
  }
}
