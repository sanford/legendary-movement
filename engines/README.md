# Legendary Movement in game engines

| Folder | Engine | Recorded runs that match | Tried on |
|---|---|---|---|
| [`godot`](godot) | Godot 4.8, Jolt physics | 64 of 69 | Linux |
| [`godot`](godot) | Godot 4.8, GodotPhysics3D | 68 of 69 | Linux |
| [`unreal`](unreal) | Unreal Engine 5.9, Chaos physics | 68 of 69 | Linux, without a screen |
| [`bevy`](bevy) | Bevy 0.20 with Rapier (`bevy_rapier3d` 0.37) | 68 of 69 | Linux |
| [`javascript`](javascript) | None: plain JavaScript, for reading, changing, or going without wasm | 69 of 69 | Anything with Node or a browser |

"Match" means the same events in the same order, and never more than 1 inch from the [recording](../conformance), using the
engine's own collision. The ones that differ do so at the limit of what the engine reports:

- **random 33** (all of them): the player slides off the edge of a thin post, and clears it one tick apart. The events still match,
  and the position is off by 1.4 inches.
- **slope slide** (Jolt only): the player clips the knife edge of a ramp by 1.6 mm, which isn't reported as a contact. The
  events still match, and the position is off by at most 5.4 inches.
- **gauntlet** (Jolt only): the same thing at the foot of a long ramp. A slide starts braking one tick early, which leaves it 4
  inches off along the track by the end of 25 seconds. The events still match.
- **random 2** (Jolt only): the run ends on the tick it touches a wall, and Jolt puts that contact 1.3 inches away. The events
  still match.
- **random 8** (Jolt only): the player lands on the lip of a block with a hundredth of an inch of overlap. Jolt doesn't report
  it, so they climb the ledge instead of landing on it.

In Godot and Bevy, only boxes and convex shapes have been tested. Unreal gets the same 68 with each world as separate blocks, as one
merged object, and as one mesh of triangles. Moving platforms haven't been tried anywhere, and neither has Unity: use the
[C interface](../rust/README.md#from-c-c-c-or-gdextension).

## Godot

Needs Godot 4.7 or newer, and Rust 1.94 or newer to build.

```sh
cd engines/godot
cargo build --release --manifest-path extension/Cargo.toml
mkdir -p project/addons/legendary_movement/bin
cp extension/target/release/*legendary_movement_godot.{so,dll,dylib} project/addons/legendary_movement/bin/   # only one of the three exists
godot --path project --editor     # press F5 for the practice world: WASD, mouse, Space, Ctrl, Q
```

Open the editor once before running the project any other way, so Godot finds the add-on. Without a screen, use
`godot --headless --path project --editor --quit-after 400`. Don't use `--import` for that first time: with Godot 4.8 it crashes
on exit with any Rust add-on, even an empty one. It does no harm, but scripts will see a failure.

For your own game, copy `project/addons/legendary_movement` and [`player.gd`](godot/project/player.gd). `LegendaryMovementBody` is a
`CharacterBody3D` whose origin is at the feet. It makes its own collision shape. Set `move_input`, `yaw`, `pitch` and `crouch`, call
`press_jump()` and friends, then `tick()` from `_physics_process` with the physics rate at 60. The `moved` signal reports
slides, wall kicks, superglides and the rest. Don't call `move_and_slide()`.

## Bevy

```toml
legendary-movement-bevy = { git = "https://github.com/sanford/legendary-movement" }
```

```rust
app.add_plugins((RapierPhysicsPlugin::<NoUserData>::default(), LegendaryMovementPlugin));
commands.spawn((LegendaryMovement::default(), Transform::from_xyz(0.0, 0.0, 0.0))); // the feet
// each frame: body.input.forward = 1.0; if jump just went down: body.input.jump_pressed = true;
// afterwards: body.player.events, body.player.eye_height()
```

`LegendaryMovementPlugin` sets `FixedUpdate` to 60 Hz. If yours has to run at another rate, skip the plugin and schedule `tick` yourself.

## Unreal

Needs Unreal Engine 5.9 and Rust.

```sh
cd engines/unreal
./setup.sh        # builds the library into the plugin. Do this before opening the project
```

For your own game, copy `Plugins/LegendaryMovement` into your project after running `setup.sh`. Add a `LegendaryMovementComponent`
to any actor, in C++ or a Blueprint. The actor's location is the player's feet. Set `Forward`, `Right`, `View`, `bCrouch` and `bSprint`,
and call `PressJump()` and friends. Put the camera at `SmoothFeet()` plus `EyeHeight()`. `OnMoved` reports slides, wall kicks,
superglides and the rest. It replaces `CharacterMovementComponent`, so don't use both. It isn't networked.

`ClimbGauge` and `SlideCooldown` are for a HUD, and `SetParameter("grapple", 0)` turns a move off, or on again as an unlock.

The project is also a playable speed course, the same one as in the browser. `npm run unreal-course` exports it again after a change.

It also runs in a browser, using Unreal 5.9's web preview. Install Emscripten 6.0.10 and `rustup component add rust-src`, then:

```sh
./setup.sh web
RunUAT.sh BuildCookRun -project="$PWD/LegendaryDemo.uproject" -platform=Wasm -clientconfig=Development \
  -build -cook -stage -pak -iostore -package -archive -archivedirectory=<folder>
```

Serve it with the `serve.py` that comes out beside it: a plain web server doesn't send the headers it needs. Add `?args=-watch`
to the address to watch a scripted lap. That lap has been tried in Chrome on a Mac; the recorded runs below have not.

If it feels wrong but the replay passes, look at what's around the movement. These all caught us:

- **Slow:** the view was 100° wide where ours is about 123° on a 16:9 screen (108° at 4:3). A narrow view looks slow at the same speed.
- **Stick look:** Unreal cuts a 25% dead zone from each axis, then `Gamepad_RightY` arrives upside down: down is positive. Take the sticks in
  `APlayerController::InputKey`, as `ALegendaryControls` does.
- **Mouse look:** Unreal multiplies it by 0.07 and by the view width. Turn off `bEnableFOVScaling`.
- **Dropped frames on the web:** Unreal's own limit of 60 drifts against the browser's. Set `t.MaxFPS=0`.
- **Lean and stairs:** `PredictWall` and `TakeStairs` are for the camera.

To check it against the recorded runs, build the project's editor target, then:

```sh
UnrealEditor-Cmd "$PWD/LegendaryDemo.uproject" -run=LegendaryReplay -nullrhi -unattended -stdout     # add -merged, -triangles, -lap for a scripted lap, or -off=slide to try them with a move switched off
```

## Writing one for another engine

These are the things that went wrong here, so you can skip them:

- **Shrink, then sweep.** Engines ignore or misreport what the box already touches. Sweep `hull.shrunk(GAP)`.
- **Use the engine for *what* was hit and `Trace::from_contacts` for *where*.** Godot only narrows a sweep to 1/256 of its length.
- **Ask for every surface at the stop, not just one.** In corners, one answer hides the wall you are about to hit. If your engine only
  gives one, nudge the shrunk box 3 `GAP` along each axis it was moving on, and see what stops it.
- **Don't trust normals at edges.** Engines report a diagonal there, which trips players on stairs. Check for a real face with a
  short ray, and use `Hull::edge_normal` if there is none. But if the reported direction doesn't oppose the move, the edge is only
  beside the player: leave it out, or a wall corner looks like a floor when you check for ground.
- **Or let the library do those two.** `Trace::add_rough_contact` (`sm_trace_contact` in C) takes what the engine said, picks the right
  side of an edge, cleans up the normal and settles ties between two walls.
- **Create the player where it starts.** Climb limits are measured from its last footing, so one made at 0 and then moved
  can't climb properly until it lands.
- **Clean up normals.** A tilt of 0.0001 on a straight wall is enough to stop a wall run.
- **Test for overlap before returning early on a zero-length move.** Mantling and standing up ask "is there room here?" that way.
- **Replay [`runs.json`](../conformance).** Every one of these looked fine by eye.

## Tests

```sh
cargo test --release --manifest-path engines/bevy/Cargo.toml
godot --headless --path engines/godot/project --script test.gd
godot --headless --path engines/godot/project --script demo_test.gd
```
