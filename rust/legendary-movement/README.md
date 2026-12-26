# Legendary Movement

First-person movement for any Rust game, inspired by Titanfall® 2 and Apex Legends™: slides, slidehops, air strafing, wall runs,
wall kicks, climbs, wall bounces, mantles, Mantle Boosts, superglides and a grapple.

It is our own interpretation, not an exact recreation. [Play it in your browser](https://sanford.github.io/legendary-movement/), or read
[how every move works](https://github.com/sanford/legendary-movement#moves-in-detail).

- **No dependencies**, no unsafe code, and it builds for WebAssembly.
- **Works with any engine.** You supply one collision function.
- **Repeatable.** The same inputs always give the same run on the same build, and a `Player` is plain data you can clone. That
  suits replays, ghosts, bots and rollback.
- **Tunable.** Every number is a field on `Params`, with its range and source in `SPECS`.

```sh
cargo add legendary-movement --git https://github.com/sanford/legendary-movement
```

## Use it

```rust
use legendary_movement::{Brush, BrushWorld, EventKind, Input, Kind, Params, Player};

let world = BrushWorld::new(vec![Brush::block([0.0, -64.0, 0.0], [4000.0, 64.0, 4000.0], Kind::Floor)]);
let params = Params::preset("Titanfall-inspired, multiplayer").unwrap();
let mut player = Player::new([0.0, 1.0, 0.0]);

for tick in 0..120 { // exactly 60 per simulated second
    let input = Input { forward: 1.0, crouch: tick >= 60, ..Default::default() };
    player.step(&input, &params, &world);
    for event in &player.events {
        if let EventKind::Slide { boost } = event.kind { println!("whoosh, +{boost:.0}"); }
    }
}
assert!(player.pos[2] < -300.0); // ran forward, which is -Z
```

## Plug in your engine

Implement `World`. `trace` sweeps a box and reports the first thing it hits. This one is only a floor:

```rust
use legendary_movement::{Hull, Trace, Vec3, World};

struct Floor;

impl World for Floor {
    fn trace(&self, from: Vec3, to: Vec3, hull: &Hull) -> Trace {
        let (a, b) = (from[1] + hull.min[1], to[1] + hull.min[1]); // height of the box's underside
        if a < 0.0 {
            let stuck = b <= 0.0;
            return Trace { start_solid: true, fraction: if stuck { 0.0 } else { 1.0 }, normal: None, end: if stuck { from } else { to } };
        }
        if b >= a || b >= 1.0 / 32.0 { return Trace::miss(to); }
        let fraction = ((a - 1.0 / 32.0) / (a - b)).max(0.0); // stop just short, so the next sweep starts clear
        let end = std::array::from_fn(|i| from[i] + (to[i] - from[i]) * fraction);
        Trace { fraction, normal: Some([0.0, 1.0, 0.0]), start_solid: false, end }
    }
}
```

With a physics library such as Rapier or Avian, call its shape cast here with a cuboid the size of `hull`.

Four things matter:

1. **Stop just short of surfaces.** Leave a gap of about 1/32 hu, or players stick to walls.
2. **Touching is not being inside.** Only set `start_solid` when the box really overlaps something.
3. **Leave the player out.** Your own collider must not block the sweep.
4. **Convert units here.** The library works in inches with Y up, and yaw 0 facing -Z. Multiply by `METRES_PER_UNIT` going out and
   divide coming back.

## In your game loop

- **Step at a fixed 60 Hz** and blend between the last two positions when drawing. In Bevy, use `FixedUpdate` with
  `Time::<Fixed>::from_hz(60.0)`.
- **Save presses between ticks**, so a quick tap is never lost.
- **Set `lurch`** on the tick a movement key goes down, and never for a stick.
- **Camera:** ease toward `eye_height()`, ease out `step_offset`, add `wall_turn` to your yaw on curved walls (spread over a few frames, or curves made of flat panels look choppy: see `src/follow.js`), and lean with `predict_wall()` before contact.
- **Knockback and launch pads:** call `launch(velocity)`. Changing `vel` directly can't lift a player off the ground.
- **Teleports and moving platforms:** call `move_to(position)`.
- **Different computers:** `sin` and `cos` can differ in the last digit between platforms, so for lockstep networking send
  positions now and then. Rollback with a server that has the final say is fine.

[`harness`](https://github.com/sanford/legendary-movement/tree/main/rust/harness) is a complete game loop to copy from, including
keyboard, mouse and gamepad.

## License

MIT. An independent fan project, not affiliated with, sponsored by or endorsed by Electronic Arts or Respawn Entertainment.
Titanfall and Apex Legends are trademarks or registered trademarks of Electronic Arts Inc. and/or its affiliates.
