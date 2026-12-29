import { compile_project, initSync } from "./generated/partup_wasm";
import wasm from "./generated/partup_wasm_bg.wasm";

type Project = { entry: string; files: Record<string, string> };
type Part = {
  id: string;
  name: string;
  color: string;
  positions: Float32Array;
};

let initialized = false;

export async function compile(
  project: Project,
): Promise<{ parts: Part[]; step: Uint8Array }> {
  const { entry, files } = project;
  if (!Object.hasOwn(files, entry)) {
    throw new Error("CAD entry is missing from the source map");
  }
  const sources = Object.entries(files);
  if (sources.length > 128) {
    throw new Error("CAD project exceeds 128 files");
  }
  let length = 0;
  for (const [name, source] of sources) {
    if (source.length > 1024 * 1024) {
      throw new Error(`${name}: CAD source exceeds 1 MiB`);
    }
    length += name.length + source.length;
  }
  if (length > 4 * 1024 * 1024) {
    throw new Error("CAD source map exceeds 4 MiB");
  }
  const manifest = JSON.stringify(Object.fromEntries(sources));
  if (
    manifest.length > 4 * 1024 * 1024 ||
    new TextEncoder().encode(manifest).byteLength > 4 * 1024 * 1024
  ) {
    throw new Error("CAD source map exceeds 4 MiB");
  }
  if (!initialized) {
    initSync({ module: wasm });
    initialized = true;
  }
  const result = compile_project(entry, manifest);
  try {
    const parts = result.take_parts().map((part) => {
      try {
        return {
          id: part.id,
          name: part.name,
          color: part.color,
          positions: part.take_positions(),
        };
      } finally {
        part.free();
      }
    });
    return { parts, step: result.take_step() };
  } finally {
    result.free();
  }
}
