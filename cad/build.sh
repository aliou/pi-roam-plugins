#!/usr/bin/env bash
set -euo pipefail

cad=$(cd -- "$(dirname -- "$0")" && pwd)
source_repo=${1:?usage: bash cad/build.sh /path/to/partup-checkout}
revision=f8f66faf65e686463c3843c14f1bc374b1a17906
[[ $(rustc --version) == 'rustc 1.95.0 '* ]]
[[ $(cargo --version) == 'cargo 1.95.0 '* ]]
[[ $(wasm-bindgen --version) == 'wasm-bindgen 0.2.130' ]]

source_dir="$cad/.build/partup-$revision"
mkdir -p "$source_dir" "$cad/generated"
git -C "$source_repo" archive "$revision" | tar -xf - -C "$source_dir"
patch -f -s -F 0 -d "$source_dir" -p1 < "$cad/partup.patch"
cp "$cad/bridge.rs" "$source_dir/web/wasm/src/lib.rs"

target="$cad/.build/target"
export CARGO_ENCODED_RUSTFLAGS
CARGO_ENCODED_RUSTFLAGS=$(printf '%s\037%s' \
  "--remap-path-prefix=$source_dir=/partup" \
  "--remap-path-prefix=${CARGO_HOME:-$HOME/.cargo}=/cargo")
cargo rustc --lib --locked --offline --release --target wasm32-unknown-unknown \
  --target-dir "$target" --manifest-path "$source_dir/web/wasm/Cargo.toml" \
  -- -C link-arg=--max-memory=536870912
wasm-bindgen --target web --remove-name-section --out-dir "$cad/generated" \
  "$target/wasm32-unknown-unknown/release/partup_wasm.wasm"
