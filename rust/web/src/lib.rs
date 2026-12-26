#![cfg(target_arch = "wasm32")]
//! The movement for a web page, as plain functions and one shared block of numbers. No generated glue: `src/movement.js`
//! is all there is on the other side. Our own worlds live in here, so a step is a single call.
use movement::{BrushWorld, ClimbZone, EventKind, Face, Hull, Input, Kind, Params, Player, Trace, Vec3, World, SPECS};
use std::cell::UnsafeCell;

/// Numbers passed either way: what a call needs, then what it answers.
const ROOM: usize = 512;
/// Numbers for each event, and the most that fit after the player's own 47.
const EVENT: usize = 9;
const EVENTS: usize = (ROOM - 48) / EVENT;

struct Shared(UnsafeCell<[f64; ROOM]>);
// SAFETY: a page runs this on one thread, and no reference outlives a call.
unsafe impl Sync for Shared {}
static SHARED: Shared = Shared(UnsafeCell::new([0.0; ROOM]));

#[allow(clippy::mut_from_ref)]
fn shared() -> &'static mut [f64; ROOM] {
    // SAFETY: as above. Each function takes it once.
    unsafe { &mut *SHARED.0.get() }
}

#[link(wasm_import_module = "page")]
extern "C" {
    /// A page's own collision. Fills in: fraction, whether there's a normal, the normal, whether it started inside something, and the end.
    #[link_name = "trace"]
    fn page_trace(id: u32, answer: *mut f64, x: f64, y: f64, z: f64, tx: f64, ty: f64, tz: f64, a: f64, b: f64, c: f64, d: f64, e: f64, f: f64);
}

/// What the player moves through.
pub enum Stage {
    /// Solid things, and light ones, which stop a rope but not a body.
    Ours { solid: BrushWorld, light: BrushWorld },
    /// The page's own, by number.
    Outside(u32),
}

impl World for Stage {
    fn trace(&self, from: Vec3, to: Vec3, hull: &Hull) -> Trace {
        match self {
            Stage::Ours { solid, light } => {
                let hit = solid.trace(from, to, hull);
                if light.brushes.is_empty() || hull.max[1] > hull.min[1] { return hit; }
                let other = light.trace(from, to, hull);
                if other.fraction < hit.fraction { other } else { hit }
            }
            Stage::Outside(id) => {
                let (mut t, a, b) = ([0.0; 9], hull.min, hull.max);
                // SAFETY: src/movement.js writes exactly these nine numbers.
                unsafe { page_trace(*id, t.as_mut_ptr(), from[0], from[1], from[2], to[0], to[1], to[2], a[0], a[1], a[2], b[0], b[1], b[2]); }
                Trace { fraction: t[0], normal: (t[1] != 0.0).then(|| vec3(&t[2..])), start_solid: t[5] != 0.0, end: vec3(&t[6..]) }
            }
        }
    }
}

fn vec3(v: &[f64]) -> Vec3 { [v[0], v[1], v[2]] }

#[no_mangle]
pub extern "C" fn lm_shared() -> *mut f64 { shared().as_mut_ptr() }

/// Name `index` of the tunable numbers. Its place goes in the shared block: address, length. 0 past the end.
#[no_mangle]
pub extern "C" fn lm_param_name(index: usize) -> i32 {
    let Some(spec) = SPECS.get(index) else { return 0 };
    let out = shared();
    out[0] = spec.name.as_ptr() as usize as f64;
    out[1] = spec.name.len() as f64;
    1
}

#[no_mangle]
pub extern "C" fn lm_params_new() -> *mut Params { Box::into_raw(Box::default()) }

/// # Safety
/// `params` must come from `lm_params_new`.
#[no_mangle]
pub unsafe extern "C" fn lm_params_set(params: *mut Params, index: usize, value: f64) {
    if let Some(field) = SPECS.get(index).and_then(|s| (*params).get_mut(s.name)) { *field = value; }
}

/// Room for `count` numbers describing a world.
#[no_mangle]
pub extern "C" fn lm_numbers(count: usize) -> *mut f64 { Box::into_raw(vec![0.0f64; count].into_boxed_slice()).cast() }

/// Builds a world, and frees the numbers. For each brush: light or not, how many faces, then for each face its normal, how many corners, and the corners.
/// # Safety
/// `numbers` must come from `lm_numbers(count)`, filled in.
#[no_mangle]
pub unsafe extern "C" fn lm_world_new(numbers: *mut f64, count: usize) -> *mut Stage {
    let all = Box::from_raw(std::ptr::slice_from_raw_parts_mut(numbers, count));
    let (mut solid, mut light) = (BrushWorld::default(), BrushWorld::default());
    let mut rest = &all[..];
    let mut take = |n: usize| { let (a, b) = rest.split_at(n); rest = b; a };
    let mut left = count;
    while left > 0 {
        let head = take(2);
        left -= 2;
        let faces = (0..head[1] as usize).map(|_| {
            let f = take(4);
            let points: Vec<Vec3> = (0..f[3] as usize).map(|_| vec3(take(3))).collect();
            left -= 4 + points.len() * 3;
            Face { normal: vec3(f), points }
        }).collect();
        let to = if head[0] != 0.0 { &mut light } else { &mut solid };
        to.brushes.push(movement::Brush::new(faces, Kind::Prop));
    }
    Box::into_raw(Box::new(Stage::Ours { solid, light }))
}

/// A world the page looks after itself. It gets asked by this number.
#[no_mangle]
pub extern "C" fn lm_world_outside(id: u32) -> *mut Stage { Box::into_raw(Box::new(Stage::Outside(id))) }

/// # Safety
/// `world` must come from `lm_world_new` or `lm_world_outside`, and not be used again.
#[no_mangle]
pub unsafe extern "C" fn lm_world_free(world: *mut Stage) { drop(Box::from_raw(world)); }

#[no_mangle]
pub extern "C" fn lm_player_new(x: f64, y: f64, z: f64) -> *mut Player { Box::into_raw(Box::new(Player::new([x, y, z]))) }

/// # Safety
/// `player` must come from `lm_player_new`, and not be used again.
#[no_mangle]
pub unsafe extern "C" fn lm_player_free(player: *mut Player) { drop(Box::from_raw(player)); }

/// Takes the ten numbers a page may have changed: position, velocity, grounded, ducked, sliding, air jumps.
fn load(s: &mut Player, from: &[f64]) {
    s.pos = vec3(from);
    s.vel = vec3(&from[3..]);
    s.grounded = from[6] != 0.0;
    s.ducked = from[7] != 0.0;
    s.sliding = from[8] != 0.0;
    s.air_jumps = from[9] as i32;
}

/// One 1/60 s. Shared block, in: the ten numbers, then yaw, pitch, forward, side. Buttons are bits: jump, crouch, sprint, grapple, a key press.
/// Out: the player's numbers. Returns how many events follow them.
/// # Safety
/// All three must come from the functions above.
#[no_mangle]
pub unsafe extern "C" fn lm_step(player: *mut Player, params: *const Params, world: *const Stage, buttons: u32) -> u32 {
    let (s, io) = (&mut *player, shared());
    load(s, io);
    let on = |bit: u32| buttons >> bit & 1 == 1;
    let input = Input { yaw: io[10], pitch: io[11], forward: io[12], side: io[13], jump_pressed: on(0), crouch: on(1), sprint: on(2), grapple_pressed: on(3), lurch: on(4) };
    s.step(&input, &*params, &*world);
    let numbers = s.numbers();
    io[..numbers.len()].copy_from_slice(&numbers);
    let count = s.events.len().min(EVENTS);
    for (e, out) in s.events.iter().zip(io[48..].chunks_exact_mut(EVENT)).take(count) {
        use EventKind::*;
        let (mut v, mut why) = ([0.0; 3], "");
        match e.kind {
            Land { fall_speed } => v[0] = fall_speed,
            Slide { boost } => v[0] = boost,
            Lurch { turn } => v[0] = turn,
            WallKick { ticks, gain } | WallJump { ticks, gain } => { v[0] = ticks as f64; v[1] = gain; }
            WallBounce { height, rise } => { v[0] = rise; v[1] = height; }
            MiniBounce { height, rise, kick } => v = [rise, height, if kick { 1.0 } else { 0.0 }],
            WallPush { height } => v[1] = height,
            Superglide { gap } => v[0] = gap as f64,
            SuperglideLate { ticks } => v[0] = ticks as f64,
            WallEnd { reason } | ClimbEnd { reason } | SuperglideMiss { reason } | GrappleEnd { reason } => why = reason,
            _ => {}
        }
        let name = e.kind.name();
        out.copy_from_slice(&[name.as_ptr() as usize as f64, name.len() as f64, e.speed, v[0], v[1], v[2], why.as_ptr() as usize as f64, why.len() as f64, e.tick as f64]);
    }
    count as u32
}

/// What a page can do to a player between steps. 0: launch at the velocity in numbers 10 to 12. 1: restore air moves. 2: keep sliding.
/// 3: move to the place in 10 to 12. The player's numbers go in and out as in `lm_step`.
/// # Safety
/// `player` must come from `lm_player_new`.
#[no_mangle]
pub unsafe extern "C" fn lm_do(player: *mut Player, what: u32) {
    let (s, io) = (&mut *player, shared());
    load(s, io);
    match what {
        0 => s.launch(vec3(&io[10..])),
        1 => s.restore_air(),
        2 => s.keep_sliding(),
        _ => s.move_to(vec3(&io[10..])),
    }
    let numbers = s.numbers();
    io[..numbers.len()].copy_from_slice(&numbers);
}

/// Shared block, out: the wall's normal, and closeness. Returns whether there is one.
/// # Safety
/// All three must come from the functions above.
#[no_mangle]
pub unsafe extern "C" fn lm_predict_wall(player: *mut Player, params: *const Params, world: *const Stage, seconds: f64, any: u32) -> u32 {
    let (s, io) = (&mut *player, shared());
    load(s, io);
    let Some(wall) = s.predict_wall(&*params, &*world, seconds, any != 0) else { return 0 };
    io[..3].copy_from_slice(&wall.normal);
    io[3] = wall.closeness;
    1
}

/// Shared block, out: where a grapple would land. Returns whether it would.
/// # Safety
/// All three must come from the functions above.
#[no_mangle]
pub unsafe extern "C" fn lm_aim_grapple(player: *mut Player, params: *const Params, world: *const Stage, yaw: f64, pitch: f64) -> u32 {
    let (s, io) = (&mut *player, shared());
    load(s, io);
    let Some(point) = s.aim_grapple(yaw, pitch, &*params, &*world) else { return 0 };
    io[..3].copy_from_slice(&point);
    1
}

/// 0: too low, 1: green, 2: past it.
/// # Safety
/// Both must come from the functions above.
#[no_mangle]
pub unsafe extern "C" fn lm_climb_zone(player: *mut Player, params: *const Params) -> u32 {
    let s = &mut *player;
    load(s, shared());
    match s.climb_zone(&*params) { ClimbZone::Mini => 0, ClimbZone::Green => 1, ClimbZone::Neutral => 2 }
}
