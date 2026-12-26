# Legendary Movement in Rust

| Folder | What it is |
|---|---|
| [`legendary-movement`](legendary-movement) | The library. No dependencies, no unsafe code. [Start here](legendary-movement/README.md) for Rust |
| [`ffi`](ffi) | A C interface to it, for any engine that can load a library |
| [`web`](web) | The library for web pages, used by [`src/movement.js`](../src/movement.js). `npm run wasm` builds it |
| [`harness`](harness) | A native practice app for Windows, macOS and Linux, with live tuning |

```sh
cargo test                                    # library and C interface
cargo run --release -p legendary-movement-harness     # the app
```

![The native practice app](../docs/native.png)

The app needs Rust 1.95 or newer and OpenGL 3.1. On Linux, install `libudev-dev` and `pkg-config` first. It has everything the
web demo has except sound.

## From C, C++, C# or GDExtension

```sh
cargo build --release -p legendary-movement-ffi
```

That gives you `liblegendary_movement.dylib`, `liblegendary_movement.so` or `legendary_movement.dll` (and a static library) in `target/release`. The
whole interface is [`legendary_movement.h`](ffi/include/legendary_movement.h), and [`example.c`](ffi/include/example.c) is a working program.

1. Create a player and parameters once: `sm_player_new`, `sm_params_new`.
2. Write a trace callback that calls your engine's box sweep, and pass what it touched to `sm_trace_contact`. Don't return the
   engine's own answer: most say a box resting on the floor is stuck, and then nothing works. The header has the steps. Unity: `Physics.BoxCast`. Unreal: `SweepSingleByChannel`. Godot:
   `PhysicsServer3D.body_test_motion` or `PhysicsDirectSpaceState3D.cast_motion`.
3. Call `sm_step` 60 times a second, then read `sm_player_state` and move your camera there.

Convert in the callback and when reading the state:

| Engine | Multiply hu by | Axes |
|---|---|---|
| Godot | 0.0254 | The same: Y up, forward is -Z |
| Unity | 0.0254 | Y up, but forward is +Z: negate Z |
| Unreal | 2.54 | Z up: Unreal (X, Y, Z) = (-z, x, y) |

Unity's `BoxCast` ignores anything the box already touches, so check `Physics.CheckBox` as well and set `start_solid`.

Godot, Bevy and Unreal are ready-made and tested: see [`engines`](../engines), which also lists what to watch out for in any engine.
The Unity steps above haven't been tried. If you get that working, please send it back.
