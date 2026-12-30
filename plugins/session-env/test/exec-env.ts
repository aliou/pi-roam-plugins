import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Context } from "@earendil-works/chord/context";
import type { ShellExecOptions } from "@earendil-works/pi-durable/env";
import { NodeExecutionEnv } from "@earendil-works/pi-roam/v1/worker";

export type TestExecutionEnvOptions = {
  cwd?: string;
  inheritEnv?: boolean;
};

export class TestExecutionEnv extends NodeExecutionEnv {
  readonly #inheritEnv: boolean;

  constructor(options: TestExecutionEnvOptions = {}) {
    super({ cwd: options.cwd ?? mkdtempSync(join(tmpdir(), "session-env-")) });
    this.#inheritEnv = options.inheritEnv ?? true;
  }

  exec(
    command: string | readonly string[],
    options: ShellExecOptions | undefined,
    context: Context,
  ) {
    if (this.#inheritEnv) {
      return super.exec(command, options, context);
    }
    return super.exec(
      command,
      {
        ...options,
        inheritEnv: false,
        env: {
          PATH: process.env.PATH ?? "/usr/bin:/bin",
          HOME: this.cwd,
          TMPDIR: "/tmp",
          ...options?.env,
        },
      },
      context,
    );
  }

  [Symbol.dispose](): void {
    rmSync(this.cwd, { recursive: true, force: true });
  }
}
