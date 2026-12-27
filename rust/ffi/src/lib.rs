//! C interface. `include/legendary_movement.h` is the documentation; keep the two in step.
#![allow(clippy::missing_safety_doc)] // the rules are in the header
use movement::{ClimbZone, EventKind, Hull, Input, Params, Player, State, Trace, World, SPECS};
use std::ffi::{c_char, c_void, CStr};

/// On the web, this library shares its memory with the C or C++ program it's linked into. Rust's own allocator would
/// take pages behind that program's back, so use the program's.
#[cfg(target_family = "wasm")]
mod shared_memory {
    use std::alloc::{GlobalAlloc, Layout};
    use std::ffi::c_void;
    extern "C" {
        fn aligned_alloc(align: usize, size: usize) -> *mut c_void;
        fn free(p: *mut c_void);
    }
    struct Host;
    // SAFETY: aligned_alloc and free are the C program's, and meet GlobalAlloc's rules when the size is a multiple of the alignment.
    unsafe impl GlobalAlloc for Host {
        unsafe fn alloc(&self, l: Layout) -> *mut u8 {
            let align = l.align().max(16);
            aligned_alloc(align, l.size().next_multiple_of(align)).cast()
        }
        unsafe fn dealloc(&self, p: *mut u8, _: Layout) { free(p.cast()) }
    }
    #[global_allocator]
    static HOST: Host = Host;
}

#[repr(C)]
#[derive(Clone, Copy, Default)]
pub struct SmVec3 { x: f64, y: f64, z: f64 }

impl From<[f64; 3]> for SmVec3 { fn from(v: [f64; 3]) -> Self { Self { x: v[0], y: v[1], z: v[2] } } }
impl From<SmVec3> for [f64; 3] { fn from(v: SmVec3) -> Self { [v.x, v.y, v.z] } }

#[repr(C)]
pub struct SmTrace { fraction: f64, end: SmVec3, normal: SmVec3, hit: i32, start_solid: i32 }

#[repr(C)]
pub struct SmInput { yaw: f64, pitch: f64, forward: f64, side: f64, jump_pressed: i32, crouch: i32, sprint: i32, grapple_pressed: i32, lurch: i32 }

#[repr(C)]
pub struct SmState {
    pos: SmVec3, vel: SmVec3, wall_normal: SmVec3, grapple_point: SmVec3,
    speed: f64, eye_height: f64, hull_height: f64, step_offset: f64, wall_turn: f64, slide_cooldown: f64,
    tick: i64, state: i32, grounded: i32, on_wall: i32, grappling: i32, event_count: i32,
}

#[repr(C)]
pub struct SmEvent { kind: i32, tick: i64, speed: f64, value: f64 }

type TraceFn = unsafe extern "C" fn(user: *mut c_void, from: *const SmVec3, to: *const SmVec3, min: *const SmVec3, max: *const SmVec3, out: *mut SmTrace);

struct Callback { call: TraceFn, user: *mut c_void }

impl World for Callback {
    fn trace(&self, from: [f64; 3], to: [f64; 3], hull: &Hull) -> Trace {
        let mut out = SmTrace { fraction: 1.0, end: to.into(), normal: SmVec3::default(), hit: 0, start_solid: 0 };
        // SAFETY: the caller of sm_step promises `call` is valid for the length of that call.
        unsafe { (self.call)(self.user, &from.into(), &to.into(), &hull.min.into(), &hull.max.into(), &mut out) };
        Trace { fraction: out.fraction, normal: (out.hit != 0).then(|| out.normal.into()), start_solid: out.start_solid != 0, end: out.end.into() }
    }
}

#[no_mangle]
pub unsafe extern "C" fn sm_player_restore_air(player: *mut Player) { if let Some(p) = player.as_mut() { p.restore_air(); } }
#[no_mangle]
pub unsafe extern "C" fn sm_player_keep_sliding(player: *mut Player) { if let Some(p) = player.as_mut() { p.keep_sliding(); } }

#[no_mangle]
pub unsafe extern "C" fn sm_trace_contact(
    from: *const SmVec3, to: *const SmVec3, min: *const SmVec3, max: *const SmVec3, point: SmVec3, normal: SmVec3, face: i32, out: *mut SmTrace,
) {
    let (Some(from), Some(to), Some(min), Some(max), Some(out)) = (from.as_ref(), to.as_ref(), min.as_ref(), max.as_ref(), out.as_mut()) else { return };
    let mut best = Trace { fraction: out.fraction, normal: (out.hit != 0).then(|| out.normal.into()), start_solid: out.start_solid != 0, end: out.end.into() };
    best.add_rough_contact((*from).into(), (*to).into(), &Hull { min: (*min).into(), max: (*max).into() }, point.into(), normal.into(), face != 0);
    if let Some(n) = best.normal { (out.fraction, out.end, out.normal, out.hit) = (best.fraction, best.end.into(), n.into(), 1); }
}

unsafe fn text<'a>(s: *const c_char) -> Option<&'a str> {
    if s.is_null() { None } else { CStr::from_ptr(s).to_str().ok() }
}

#[no_mangle]
pub unsafe extern "C" fn sm_params_new(preset: *const c_char) -> *mut Params {
    let params = if preset.is_null() { Some(Params::default()) } else { text(preset).and_then(Params::preset) };
    params.map_or(std::ptr::null_mut(), |p| Box::into_raw(Box::new(p)))
}
#[no_mangle]
pub unsafe extern "C" fn sm_params_free(params: *mut Params) { if !params.is_null() { drop(Box::from_raw(params)); } }
#[no_mangle]
pub unsafe extern "C" fn sm_params_set(params: *mut Params, name: *const c_char, value: f64) -> i32 {
    let slot = params.as_mut().zip(text(name)).and_then(|(p, n)| p.get_mut(n));
    slot.map_or(0, |v| { *v = value; 1 })
}
#[no_mangle]
pub unsafe extern "C" fn sm_params_get(params: *const Params, name: *const c_char) -> f64 {
    params.as_ref().zip(text(name)).and_then(|(p, n)| p.get(n)).unwrap_or(f64::NAN)
}
#[no_mangle]
pub extern "C" fn sm_params_count() -> i32 { SPECS.len() as i32 }

#[no_mangle]
pub extern "C" fn sm_player_new(pos: SmVec3) -> *mut Player { Box::into_raw(Box::new(Player::new(pos.into()))) }
#[no_mangle]
pub unsafe extern "C" fn sm_player_clone(player: *const Player) -> *mut Player {
    player.as_ref().map_or(std::ptr::null_mut(), |p| Box::into_raw(Box::new(p.clone())))
}
#[no_mangle]
pub unsafe extern "C" fn sm_player_free(player: *mut Player) { if !player.is_null() { drop(Box::from_raw(player)); } }
#[no_mangle]
pub unsafe extern "C" fn sm_player_set(player: *mut Player, pos: SmVec3, vel: SmVec3) {
    let Some(p) = player.as_mut() else { return };
    let vel = vel.into();
    p.move_to(pos.into());
    if vel != p.vel { p.launch(vel); }
}

#[no_mangle]
pub unsafe extern "C" fn sm_step(player: *mut Player, input: *const SmInput, params: *const Params, trace: Option<TraceFn>, user: *mut c_void) {
    let (Some(player), Some(i), Some(params), Some(call)) = (player.as_mut(), input.as_ref(), params.as_ref(), trace) else { return };
    let input = Input {
        yaw: i.yaw, pitch: i.pitch, forward: i.forward, side: i.side,
        jump_pressed: i.jump_pressed != 0, crouch: i.crouch != 0, sprint: i.sprint != 0, grapple_pressed: i.grapple_pressed != 0, lurch: i.lurch != 0,
    };
    player.step(&input, params, &Callback { call, user });
}

#[no_mangle]
pub unsafe extern "C" fn sm_player_predict_wall(
    player: *const Player, params: *const Params, seconds: f64, trace: Option<TraceFn>, user: *mut c_void, normal: *mut SmVec3, closeness: *mut f64,
) -> i32 {
    let (Some(player), Some(params), Some(call)) = (player.as_ref(), params.as_ref(), trace) else { return 0 };
    let Some(wall) = player.predict_wall(params, &Callback { call, user }, seconds, false) else { return 0 };
    if !normal.is_null() { normal.write(wall.normal.into()); }
    if !closeness.is_null() { closeness.write(wall.closeness); }
    1
}

#[no_mangle]
pub unsafe extern "C" fn sm_player_climb_gauge(
    player: *const Player, params: *const Params, trace: Option<TraceFn>, user: *mut c_void, height: *mut f64, zone: *mut i32,
) -> i32 {
    let (Some(player), Some(params), Some(call)) = (player.as_ref(), params.as_ref(), trace) else { return 0 };
    if params.climb == 0.0 || params.wall_bounce == 0.0 { return 0; }
    if player.state() != State::Climb && player.predict_wall(params, &Callback { call, user }, 0.4, true).is_none() { return 0; }
    if !height.is_null() { height.write(player.climb_height()); }
    if !zone.is_null() { zone.write(match player.climb_zone(params) { ClimbZone::Mini => 0, ClimbZone::Green => 1, ClimbZone::Neutral => 2 }); }
    1
}

#[no_mangle]
pub unsafe extern "C" fn sm_player_grapple_cooldown(player: *const Player) -> f64 { player.as_ref().map_or(0.0, Player::grapple_cooldown) }

#[no_mangle]
pub unsafe extern "C" fn sm_player_state(player: *const Player, out: *mut SmState) {
    let (Some(p), false) = (player.as_ref(), out.is_null()) else { return };
    let hook = p.grapple_point();
    out.write(SmState {
        pos: p.pos.into(), vel: p.vel.into(),
        wall_normal: p.wall_normal().unwrap_or_default().into(), grapple_point: hook.map(|h| h.0).unwrap_or_default().into(),
        speed: p.speed(), eye_height: p.eye_height(), hull_height: p.hull().max[1], step_offset: p.step_offset, wall_turn: p.wall_turn, slide_cooldown: p.slide_cooldown(),
        tick: p.tick, grounded: p.grounded as i32, on_wall: p.wall_normal().is_some() as i32, grappling: hook.is_some() as i32,
        event_count: p.events.len() as i32,
        state: match p.state() {
            State::Ground => 0, State::Crouch => 1, State::Slide => 2, State::Air => 3,
            State::WallRun => 4, State::Climb => 5, State::Mantle => 6, State::Grapple => 7,
        },
    });
}

#[no_mangle]
pub unsafe extern "C" fn sm_player_event(player: *const Player, index: i32, out: *mut SmEvent) -> i32 {
    let event = player.as_ref().and_then(|p| p.events.get(usize::try_from(index).ok()?));
    let (Some(e), false) = (event, out.is_null()) else { return 0 };
    use EventKind::*;
    let (kind, value) = match e.kind {
        Jump => (0, 0.0), Hop => (1, 0.0), SlideJump => (2, 0.0), DoubleJump => (3, 0.0),
        Land { fall_speed } => (4, fall_speed), Slide { boost } => (5, boost), Lurch { turn } => (6, turn),
        WallStart => (7, 0.0), WallEnd { .. } => (8, 0.0), WallKick { gain, .. } => (9, gain), WallJump { gain, .. } => (10, gain),
        ClimbStart => (11, 0.0), ClimbEnd { .. } => (12, 0.0),
        WallBounce { rise, .. } => (13, rise), MiniBounce { rise, .. } => (14, rise), WallPush { height } => (15, height),
        Mantle => (16, 0.0), Superglide { gap } => (17, gap as f64), SuperglideMiss { .. } => (18, 0.0), SuperglideLate { ticks } => (18, ticks as f64),
        GrappleStart => (19, 0.0), GrappleRelease => (20, 0.0), GrappleEnd { .. } => (21, 0.0), GrappleMiss => (22, 0.0),
        MantleBoost => (23, 0.0),
    };
    out.write(SmEvent { kind, tick: e.tick, speed: e.speed, value });
    1
}
