#!/bin/sh
# Builds the Rust library and puts it, with its header, where the plugin looks.
set -e
cd "$(dirname "$0")"
to=Plugins/LegendaryMovement/Source/LegendaryMovementLibrary
case "$(uname)" in Darwin) os=Mac;; Linux) os=Linux;; *) os=Win64;; esac
cargo build --release --locked --manifest-path ../../rust/Cargo.toml -p legendary-movement-ffi
target=${CARGO_TARGET_DIR:-../../rust/target}
mkdir -p $to/include $to/lib/$os
cp ../../rust/ffi/include/legendary_movement.h $to/include/
if [ $os = Win64 ]; then cp "$target/release/legendary_movement.lib" $to/lib/$os/; else cp "$target/release/liblegendary_movement.a" $to/lib/$os/; fi
echo "Ready: $to/lib/$os"
