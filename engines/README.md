# Legendary Movement in game engines

| Folder | Engine | Recorded runs that match | Tried on |
|---|---|---|---|
| [`godot`](godot) | Godot 4.8, Jolt physics | 60 of 65 | Linux |
| [`godot`](godot) | Godot 4.8, GodotPhysics3D | 60 of 61, not yet tried on the four newest | Linux |
| [`bevy`](bevy) | Bevy 0.20 with Rapier (`bevy_rapier3d` 0.37) | 64 of 65 | Linux |

"Match" means the same events in the same order, and never more than 1 inch from the [recording](../conformance), using the
engine's own collision. The ones that differ do so at the limit of what the engine reports:

- **random 33** (all three): the player slides off the edge of a thin post, and clears it one tick apart. The events still match,
  and the position is off by 1.4 inches.
- **slope slide** (Jolt only): the player clips the knife edge of a ramp by 1.6 mm, which isn't reported as a contact. The
  events still match, and the position is off by at most 5.4 inches.
- **gauntlet** (Jolt only): the same thing at the foot of a long ramp. A slide starts braking one tick early, which leaves it 4
  inches off along the track by the end of 25 seconds. The events still match.
- **random 2** (Jolt only): the run ends on the tick it touches a wall, and Jolt puts that contact 1.3 inches away. The events
  still match.
- **random 8** (Jolt only): the player lands on the lip of a block with a hundredth of an inch of overlap. Jolt doesn't report
  it, so they climb the ledge instead of landing on it.

Everything here collides with boxes and convex shapes in the tests. Triangle meshes and moving platforms haven't been tried.
Unity and Unreal haven't either: use the [C interface](../rust/README.md#from-c-c-c-or-gdextension).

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

## Writing one for another engine

These are the things that went wrong here, so you can skip them:

- **Shrink, then sweep.** Engines ignore or misreport what the box already touches. Sweep `hull.shrunk(GAP)`.
- **Use the engine for *what* was hit and `Trace::from_contacts` for *where*.** Godot only narrows a sweep to 1/256 of its length.
- **Ask for every surface at the stop, not just one.** In corners, one answer hides the wall you are about to hit.
- **Don't trust normals at edges.** Engines report a diagonal there, which trips players on stairs. Check for a real face with a
  short ray, and use `Hull::edge_normal` if there is none. But if the reported direction doesn't oppose the move, the edge is only
  beside the player: leave it out, or a wall corner looks like a floor when you check for ground.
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
