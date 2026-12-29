# Studio CAD

Compile a named, in-memory Partdown project to selectable meshes and STEP. Run `compile({ entry, files })` from `cad/index.ts` inside a dedicated worker. It accepts both Partdown 2 and 3, with a `.part` or `.asm` entry and sibling sources keyed by filename.

```ts
const { parts, step } = await compile({ entry: "main.asm", files });
```

- `parts`: one record per placed leaf, not per unique source. Each has a stable placement `id` (for example `carrier.pad[1]`), its part declaration `name`, and its `#rrggbb` `color` (neutral gray when unset). `positions` is a `Float32Array` of nonindexed XYZ triangles in millimeters, Z-up, with placement baked in. A single part uses its filename as its `id`.
- `step`: a `Uint8Array` of the complete entry's STEP export. An assembly export is flattened at its declared joint settings; it does not preserve instance IDs or expose named poses. Use `parts` for selection and per-instance mesh export.
- Compile, model check, tessellation, and STEP errors reject as `Error`. Mesh output requires triangles for every face. Partdown diagnostics include the source name and location where available. Asset imports (such as STL, STEP and SVG) cannot read disk; sibling `.part` references use `files`.

The adapter caps the manifest at 128 files, 1 MiB per file, 4 MiB of serialized UTF-8 input, 128 placed leaves, 500,000 triangles, and 16 MiB of STEP. The WASM module caps linear memory at 512 MiB per instance. This does not cap worker time or allocations outside WASM. A dedicated worker must own timeouts and termination. Do not initialize this module in the scene worker or viewer frame.

## Build and bundle

Use a local PartUp checkout with commit `f8f66faf65e686463c3843c14f1bc374b1a17906` available. Provide Rust and Cargo 1.95.0 with the `wasm32-unknown-unknown` target, an available WASM linker (LLD 21.1.8 on macOS), and wasm-bindgen-cli 0.2.130. Cargo's cache must already contain the dependencies in the upstream `web/wasm/Cargo.lock`, including SpringRep revision `9d8041dbfb5983e3ce1ab3057f29633597eb90c9`. The build itself is offline and does not change the checkout.

From the repository root:

```sh
nix develop --offline --command bash cad/build.sh /path/to/partup-checkout
```

The recipe archives the pinned sources, applies `cad/partup.patch`, replaces the upstream WASM playground entry with `cad/bridge.rs`, and generates `cad/generated/partup_wasm.js`, its declarations, and `partup_wasm_bg.wasm`. The plugin build must generate or stage the entire `cad/generated/` directory before bundling the dedicated CAD worker. Keep the output out of Git. Bundle with esbuild's `.wasm: binary` loader so the worker initializes from explicit bytes and never fetches a WASM URL. Include `cad/licenses/` when distributing the artifact.

## Verify

From the repository root after generation, with esbuild on `PATH`:

```sh
esbuild cad/test/compile.test.mjs --bundle --platform=node --format=esm \
  --loader:.wasm=binary --outfile=cad/.build/compile.test.mjs
nix develop --offline --command node --test cad/.build/compile.test.mjs
```

The tests compile synthetic Partdown with the actual WASM engine. They do not read project or conversation assets.

## Licenses

PartUp, PartUp IR, and the upstream WASM bridge use Apache-2.0. `cad/partup.patch` adds in-memory source resolution and per-instance geometry, and prevents incomplete mesh export. `cad/licenses/Dependencies.txt` lists SpringRep and the normal WASM dependency tree; it does not list every crate in the lockfile. Embedded DejaVu outlines use `cad/licenses/DejaVu.txt`.
