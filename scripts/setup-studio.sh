#!/usr/bin/env bash
set -euo pipefail

if [[ ! -f cad/build.sh ]]; then
  printf '%s\n' 'Studio CAD sources are missing. Run setup from a checkout that includes cad/build.sh.' >&2
  exit 1
fi

state="$PWD/cad/.build/bootstrap"
source_repo="$state/partup"
target=wasm32-unknown-unknown
revision=f8f66faf65e686463c3843c14f1bc374b1a17906
rust=1.95.0
bindgen=0.2.130
export CARGO_HOME="$state/cargo" RUSTUP_HOME="$state/rustup"
mkdir -p "$state"

outputs=(
  cad/generated/partup_wasm.js
  cad/generated/partup_wasm.d.ts
  cad/generated/partup_wasm_bg.wasm
  cad/generated/partup_wasm_bg.wasm.d.ts
)
stamp="$state/kernel.hashes"

kernel_hashes() {
  local file
  for file in "${outputs[@]}"; do
    [[ -s "$file" ]] || return 1
  done
  uname -sm && git hash-object --no-filters -- scripts/setup-studio.sh cad/build.sh \
    cad/bridge.rs cad/partup.patch "${outputs[@]}"
}

install_workspace() {
  printf '%s\n' 'Installing locked workspace dependencies'
  exec pnpm install --frozen-lockfile
}

if [[ -f "$stamp" ]] && hashes=$(kernel_hashes) && [[ $hashes == "$(<"$stamp")" ]]; then
  printf '%s\n' 'Reusing the Studio CAD kernel'
  install_workspace
fi

has_rust() {
  local libdir
  [[ $(rustc --version 2>/dev/null) == "rustc $rust "* ]] || return 1
  [[ $(cargo --version 2>/dev/null) == "cargo $rust "* ]] || return 1
  libdir=$(rustc --print target-libdir --target "$target") || return 1
  compgen -G "$libdir/libcore-*.rlib" >/dev/null
}

if ! has_rust; then
  if ! command -v rustup >/dev/null; then
    printf 'Provide rustup or Rust and Cargo %s with %s on PATH.\n' "$rust" "$target" >&2
    exit 1
  fi
  printf 'Provisioning Rust %s for %s\n' "$rust" "$target"
  rustup toolchain install "$rust" --profile minimal --target "$target"
  export PATH="$(dirname "$(rustup which --toolchain "$rust" rustc)"):$PATH"
  has_rust
fi

printf '%s\n' 'Checking the WASM linker'
set --
if [[ -n ${CARGO_TARGET_WASM32_UNKNOWN_UNKNOWN_LINKER:-} ]]; then
  set -- -C "linker=$CARGO_TARGET_WASM32_UNKNOWN_UNKNOWN_LINKER"
fi
if ! rustc --target "$target" --crate-type cdylib --crate-name studio_link_probe \
  "$@" -o "$state/link-probe.wasm" - <<< 'pub fn probe() {}'; then
  printf '%s\n' 'Set CARGO_TARGET_WASM32_UNKNOWN_UNKNOWN_LINKER to a working wasm-ld, or use the pinned rustup toolchain with bundled LLD.' >&2
  exit 1
fi

export PATH="$state/bin:$PATH"
if [[ $(wasm-bindgen --version 2>/dev/null) != "wasm-bindgen $bindgen" ]]; then
  printf 'Provisioning wasm-bindgen-cli %s\n' "$bindgen"
  cargo install --locked --version "=$bindgen" --root "$state" wasm-bindgen-cli
fi
[[ $(wasm-bindgen --version) == "wasm-bindgen $bindgen" ]]

if [[ ! -d "$source_repo/.git" ]]; then
  git init --quiet "$source_repo"
fi
if ! git -C "$source_repo" cat-file -e "$revision^{commit}" 2>/dev/null; then
  printf 'Fetching PartUp %s\n' "$revision"
  GIT_TERMINAL_PROMPT=0 git -C "$source_repo" fetch --no-tags --depth=1 \
    https://github.com/pzfreo/partup.git "$revision:refs/studio/partup"
fi

printf '%s\n' 'Preparing locked CAD dependencies'
source_dir="$PWD/cad/.build/partup-$revision"
mkdir -p "$source_dir"
git -C "$source_repo" archive "$revision" | tar -xf - -C "$source_dir"
manifest="$source_dir/web/wasm/Cargo.toml"
if ! cargo fetch --offline --locked --target "$target" --manifest-path "$manifest"; then
  cargo fetch --locked --target "$target" --manifest-path "$manifest"
fi

printf '%s\n' 'Building the Studio CAD kernel'
bash cad/build.sh "$source_repo"
hashes=$(kernel_hashes)
printf '%s\n' "$hashes" > "$stamp"

install_workspace
