# Studio CAD setup

From the repository root, on a checkout that includes `cad/build.sh`, run:

```sh
./.agents/setup
```

You need Nix with flakes enabled, Git, a host C toolchain for building
wasm-bindgen, and `rustup` on `PATH`. If Rust and Cargo 1.95.0 with the
`wasm32-unknown-unknown` target and a WASM linker are already available,
setup can use them instead of rustup. Setup reuses wasm-bindgen 0.2.130 if it
is on `PATH`. Before fetching CAD dependencies or installing wasm-bindgen,
setup checks that Rust can link a small WASM library. If your Rust distribution
does not bundle LLD, set `CARGO_TARGET_WASM32_UNKNOWN_UNKNOWN_LINKER` to the
path of a working `wasm-ld` (LLD 21.1.8 on macOS).

The first run needs network access to provision missing tools, fetch the
pinned PartUp commit and its locked Cargo dependencies, and install the
locked pnpm workspace. Setup then builds the kernel with `cad/build.sh`
offline before pnpm runs Studio's prepare script. Allow time for the first
Rust build. Setup skips the kernel build when the platform, recipe, patch,
bridge, and generated files match the recorded hashes. Otherwise it rebuilds
with the cached checkout, toolchain, and Cargo dependencies where available.
Either path runs the frozen workspace install and its usual lifecycle hooks.

CAD build state and generated bindings stay in the ignored `cad/.build/`
and `cad/generated/` directories. Setup does not change direnv settings or
install a global Rust toolchain. A successful run leaves the CAD worker
ready to bundle; `nix develop --command pnpm build` verifies the workspace
build. For kernel tests and output details, see `cad/README.md`.
