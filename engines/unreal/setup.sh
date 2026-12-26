#!/bin/sh
# Builds the Rust library and puts it, with its header, where the plugin looks.
#   ./setup.sh        for this computer
#   ./setup.sh web    for the web too. Needs `rustup component add rust-src`
set -e
cd "$(dirname "$0")"
to=Plugins/LegendaryMovement/Source/LegendaryMovementLibrary
target=${CARGO_TARGET_DIR:-../../rust/target}
ffi="--release --locked --manifest-path ../../rust/Cargo.toml -p legendary-movement-ffi"
mkdir -p $to/include
cp ../../rust/ffi/include/legendary_movement.h $to/include/

case "$(uname)" in Darwin) os=Mac;; Linux) os=Linux;; *) os=Win64;; esac
cargo build $ffi
mkdir -p $to/lib/$os
if [ $os = Win64 ]; then cp "$target/release/legendary_movement.lib" $to/lib/$os/; else cp "$target/release/liblegendary_movement.a" $to/lib/$os/; fi
echo "Ready: $to/lib/$os"

if [ "$1" = web ]; then
	# Unreal's web build is 64-bit with threads. Rust has no ready-made standard library for that, so build it here.
	# RUSTC_BOOTSTRAP allows that on a stable compiler.
	export RUSTC_BOOTSTRAP=1 CARGO_PROFILE_RELEASE_PANIC=abort RUSTFLAGS="-C target-feature=+atomics,+bulk-memory,+mutable-globals,+sign-ext,+nontrapping-fptoint"
	cargo rustc $ffi --lib --crate-type staticlib --target wasm64-unknown-unknown -Z build-std=std,panic_abort
	mkdir -p $to/lib/Wasm
	cp "$target/wasm64-unknown-unknown/release/liblegendary_movement.a" $to/lib/Wasm/
	echo "Ready: $to/lib/Wasm"
fi
