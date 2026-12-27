//! The movement itself: every rule, and the only place to change one. The web demo runs this too. After a change, `npm run wasm` and
//! `npm run conformance` pass it on, and every port is checked against the runs that records.
use crate::math::*;
use crate::{Hull, Params, Trace, World, TICK};

const GRAVITY: f64 = 800.0;
const GROUND_NORMAL: f64 = 0.7; // steeper than ~45 degrees is not ground
const WALL_NORMAL: f64 = 0.3; // |normal.y| below this can be wall-run
const FACING: f64 = 0.7; // cos 45.57: how squarely you must look at a wall to climb it
const REGRAB: f64 = 0.9; // cos 25.84: walls turned less than this count as the same wall
const HOLD_GRIP: f64 = 1800.0; // hu/s^2: how fast a run stops you falling
const HOLD_SINK: f64 = 200.0; // hu/s: how fast you sink once a run has lost its hold
const PULL_HEIGHT: f64 = 40.0; // grapple pulls from the chest
const LONG_AGO: i64 = -1_000_000;
const UP: Vec3 = [0.0, 1.0, 0.0];

fn ticks(seconds: f64) -> i64 { (seconds / TICK).round() as i64 }
fn seconds(ticks: i64) -> f64 { ticks as f64 * TICK }

/// What the player is pressing during one tick.
///
/// `*_pressed` fields are true only on the tick the button goes down. If you read input once per drawn
/// frame, save presses up until the next tick so quick taps are never lost.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Input {
    /// View direction in radians. 0 faces -Z, growing to the left.
    pub yaw: f64,
    /// View direction in radians. Positive looks up.
    pub pitch: f64,
    /// -1 (back) to 1 (forward).
    pub forward: f64,
    /// -1 (left) to 1 (right).
    pub side: f64,
    /// Jump went down this tick. Also releases the grapple.
    pub jump_pressed: bool,
    /// Crouch is held.
    pub crouch: bool,
    /// Sprint is held. Not needed while `auto_sprint` is on.
    pub sprint: bool,
    /// Grapple went down this tick. Fires, or lets go.
    pub grapple_pressed: bool,
    /// A movement *key* went down this tick. Leave false for analog sticks, which never lurch.
    pub lurch: bool,
}

/// What the player is doing. See [`Player::state`].
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[allow(missing_docs)]
pub enum State { Ground, Crouch, Slide, Air, WallRun, Climb, Mantle, Grapple }

impl State {
    /// Lower-case name, for showing on screen.
    pub fn name(self) -> &'static str {
        match self {
            State::Ground => "ground",
            State::Crouch => "crouch",
            State::Slide => "slide",
            State::Air => "air",
            State::WallRun => "wall run",
            State::Climb => "climb",
            State::Mantle => "mantle",
            State::Grapple => "grapple",
        }
    }
}

/// Something that happened during a tick: use these for sound, animation and scoring.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Event {
    /// What happened.
    pub kind: EventKind,
    /// [`Player::tick`] when it happened.
    pub tick: i64,
    /// Horizontal speed at that moment, in hu/s.
    pub speed: f64,
}

/// The kinds of [`Event`]. Heights are in hu, speeds in hu/s.
#[derive(Clone, Copy, Debug, PartialEq)]
#[allow(missing_docs)]
pub enum EventKind {
    Jump,
    /// Jumped right after landing.
    Hop,
    SlideJump,
    DoubleJump,
    Land { fall_speed: f64 },
    /// `boost` is 0 while the boost is cooling down.
    Slide { boost: f64 },
    /// Momentum bent toward a fresh key press. `turn` is in degrees.
    Lurch { turn: f64 },
    WallStart,
    WallEnd { reason: &'static str },
    /// A wall jump within 5 ticks of contact. `gain` is the change in horizontal speed since contact.
    WallKick { ticks: i64, gain: f64 },
    WallJump { ticks: i64, gain: f64 },
    ClimbStart,
    ClimbEnd { reason: &'static str },
    /// `height` is measured from the last footing; `rise` is how much higher the jump goes.
    WallBounce { height: f64, rise: f64 },
    /// `kick` means crouch was pressed on the same tick.
    MiniBounce { height: f64, rise: f64, kick: bool },
    WallPush { height: f64 },
    Mantle,
    Superglide { gap: i64 },
    SuperglideMiss { reason: &'static str },
    /// Crouch came this many ticks after jump: too late.
    SuperglideLate { ticks: i64 },
    /// The hook attached.
    GrappleStart,
    /// The player let go.
    GrappleRelease,
    /// The rope ended by itself.
    GrappleEnd { reason: &'static str },
    /// Nothing in range.
    GrappleMiss,
    /// Launched off a ledge late in a mantle.
    MantleBoost,
}

impl EventKind {
    /// Short name, the one used in `conformance/runs.json`.
    pub fn name(self) -> &'static str {
        use EventKind::*;
        match self {
            Jump => "jump",
            Hop => "hop",
            SlideJump => "slide jump",
            DoubleJump => "double jump",
            Land { .. } => "land",
            Slide { .. } => "slide",
            Lurch { .. } => "lurch",
            WallStart => "wall",
            WallEnd { .. } => "wall end",
            WallKick { .. } => "wall kick",
            WallJump { .. } => "wall jump",
            ClimbStart => "climb",
            ClimbEnd { .. } => "climb end",
            WallBounce { .. } => "wall bounce",
            MiniBounce { .. } => "mini-bounce",
            WallPush { .. } => "wall push",
            Mantle => "mantle",
            MantleBoost => "mantle boost",
            Superglide { .. } => "superglide",
            SuperglideMiss { .. } | SuperglideLate { .. } => "superglide miss",
            GrappleStart => "grapple",
            GrappleRelease => "release",
            GrappleEnd { .. } => "grapple end",
            GrappleMiss => "grapple miss",
        }
    }
}

/// Which wall-bounce zone the feet are in. See [`Player::climb_zone`].
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[allow(missing_docs)]
pub enum ClimbZone { Mini, Green, Neutral }

/// A wall the player is about to touch. See [`Player::predict_wall`].
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct WallAhead {
    /// Points out of the wall.
    pub normal: Vec3,
    /// 0 when it is just in reach, rising to 1 at contact.
    pub closeness: f64,
}

#[derive(Clone, Copy, Debug, PartialEq)]
struct WallRun { normal: Vec3, from: Option<Vec3>, start_tick: i64, entry_speed: f64, push_ticks: i32 }
#[derive(Clone, Copy, Debug, PartialEq)]
struct Climb { normal: Vec3, start_tick: i64, y: f64 }
#[derive(Clone, Copy, Debug, PartialEq)]
struct Touched { normal: Vec3, y: f64 }
#[derive(Clone, Copy, Debug, PartialEq)]
struct Mantle { from: Vec3, to: Vec3, t: f64, exit: Vec3, jump_tick: Option<i64>, told: bool }
#[derive(Clone, Copy, Debug, PartialEq)]
struct Grapple { point: Vec3, start_tick: i64, travel: i64, attach_tick: Option<i64>, base_speed: f64, entry_rise: f64, rope: f64, closing: bool, reeled: bool, slow_ticks: i32, blocked_ticks: i32 }

/// What to do after `slide_move` hits something.
#[derive(Clone, Copy, PartialEq)]
enum Hit { Slide, Stop, Turned }

/// One player. Plain data: clone it to save a moment for replays or network rollback.
#[derive(Clone, Debug, PartialEq)]
pub struct Player {
    /// Position of the feet. Use [`Player::move_to`] to teleport.
    pub pos: Vec3,
    /// Velocity in hu/s. Use [`Player::launch`] for knockback, launch pads and explosions.
    pub vel: Vec3,
    /// Ticks simulated so far.
    pub tick: i64,
    /// Standing on something.
    pub grounded: bool,
    /// Using the short hull.
    pub ducked: bool,
    /// Sliding. Stays true for the tick a slide leaves the ground.
    pub sliding: bool,
    /// Double jumps left.
    pub air_jumps: i32,
    /// Vertical snap from a stair this tick. Ease it out in the camera.
    pub step_offset: f64,
    /// Radians the wall you're running on bent this tick. Add it to your yaw so the view follows the wall.
    pub wall_turn: f64,
    /// What happened during the last [`Player::step`]. Cleared at the start of each one.
    pub events: Vec<Event>,
    jump_buffer: i32,
    coyote_until: i64,
    jump_tick: i64,
    land_tick: i64,
    slide_ready_tick: i64,
    wall: Option<WallRun>,
    last_wall: Option<Touched>,    // since last touching ground
    wall_kick_info: Option<WallRun>, // the wall just left, for coyote wall jumps
    wall_coyote_until: i64,
    wall_lift: bool,
    grapple: Option<Grapple>,
    grapple_ready_tick: i64,
    launch: f64,
    mantle: Option<Mantle>,
    climb: Option<Climb>,
    last_climb: Option<Touched>,
    climb_base: f64, // climb zones are measured from here: normally your last footing
    fatigued: bool,
    crouch_was: bool,
    glide_jump_tick: i64,
}

/// Everything that stays the same during one tick.
struct Ctx<'a, W: ?Sized> {
    input: &'a Input,
    p: &'a Params,
    world: &'a W,
    forward: Vec3,
    right: Vec3,
    wish: Vec3,
    wish_amount: f64,
    crouch_pressed: bool,
}

impl<W: ?Sized> Ctx<'_, W> {
    fn steering(&self) -> bool { len(self.wish) > 0.0 }
}

impl Player {
    /// A standing player with their feet at `pos`.
    pub fn new(pos: Vec3) -> Self {
        Self {
            pos, vel: ZERO, tick: 0,
            grounded: false, ducked: false, sliding: false,
            air_jumps: 0, step_offset: 0.0, wall_turn: 0.0, events: Vec::new(),
            jump_buffer: 0, coyote_until: -1, jump_tick: LONG_AGO, land_tick: LONG_AGO,
            slide_ready_tick: 0,
            wall: None, last_wall: None, wall_kick_info: None, wall_coyote_until: -1, wall_lift: true,
            grapple: None, grapple_ready_tick: 0, launch: 0.0,
            mantle: None, climb: None, last_climb: None, climb_base: pos[1],
            fatigued: false, crouch_was: false, glide_jump_tick: LONG_AGO,
        }
    }

    /// Advance by one [`TICK`]. The same inputs always give the same run.
    pub fn step<W: World + ?Sized>(&mut self, input: &Input, params: &Params, world: &W) {
        self.advance(input, params, world);
        self.crouch_was = input.crouch;
        if self.grounded || self.pos[1] < self.climb_base { self.climb_base = self.pos[1]; }
    }

    /// Set the velocity from outside: launch pads, knockback, explosions. Lets go of a wall or ledge. Over 140 up leaves the ground.
    pub fn launch(&mut self, vel: Vec3) {
        self.vel = vel;
        self.mantle = None;
        self.climb = None;
        self.wall = None;
        if vel[1] > 140.0 {
            self.grounded = false;
            self.sliding = false;
            self.jump_buffer = 0;
            self.coyote_until = -1;
            self.wall_coyote_until = -1;
            self.launch = 0.0;
        }
    }

    /// Give back a double jump and the lift at the start of a wall run, as landing does. Good for launch pads.
    pub fn restore_air(&mut self) {
        self.air_jumps = self.air_jumps.max(1);
        self.wall_lift = true;
    }

    /// If the player is crouched on the ground, get a slide going again without a boost. Good for boost strips.
    pub fn keep_sliding(&mut self) {
        if self.grounded && self.ducked { self.sliding = true; }
    }

    /// Put the player somewhere else, keeping their speed. A small move (a lift, a push) carries on with what they were
    /// doing. More than 32 units lets go of walls, ledges and the grapple.
    pub fn move_to(&mut self, pos: Vec3) {
        let by = sub(pos, self.pos);
        self.pos = pos;
        if len(by) <= 32.0 {
            if let Some(m) = &mut self.mantle { m.from = add(m.from, by); m.to = add(m.to, by); }
            return;
        }
        self.mantle = None;
        self.climb = None;
        self.wall = None;
        self.grapple = None;
        self.last_wall = None;
        self.last_climb = None;
        self.climb_base = pos[1];
        self.jump_buffer = 0;
        self.coyote_until = -1;
        self.wall_coyote_until = -1;
        self.launch = 0.0;
    }

    /// What the player is doing right now.
    pub fn state(&self) -> State {
        if self.mantle.is_some() { State::Mantle }
        else if self.climb.is_some() { State::Climb }
        else if self.hooked().is_some() { State::Grapple }
        else if self.wall.is_some() { State::WallRun }
        else if self.sliding && self.grounded { State::Slide }
        else if !self.grounded { State::Air }
        else if self.ducked { State::Crouch }
        else { State::Ground }
    }

    /// Horizontal speed in hu/s.
    pub fn speed(&self) -> f64 { len2(self.vel) }

    /// Camera height above [`Player::pos`]. Ease toward it rather than snapping.
    pub fn eye_height(&self) -> f64 { if self.ducked { 38.0 } else { 60.0 } }

    /// The box the player takes up.
    pub fn hull(&self) -> Hull { if self.ducked { Hull::CROUCHED } else { Hull::STANDING } }

    /// Outward normal of the wall being run or climbed.
    pub fn wall_normal(&self) -> Option<Vec3> { self.wall.map(|w| w.normal).or(self.climb.map(|c| c.normal)) }

    /// Where the hook is or is heading, and how far out it has travelled from 0 to 1.
    pub fn grapple_point(&self) -> Option<(Vec3, f64)> {
        self.grapple.map(|g| (g.point, match g.attach_tick {
            Some(_) => 1.0,
            None => clamp((self.tick - g.start_tick) as f64 / g.travel.max(1) as f64, 0.0, 1.0),
        }))
    }

    /// Seconds until a slide gives a boost again. 0 means ready.
    pub fn slide_cooldown(&self) -> f64 { seconds((self.slide_ready_tick - self.tick).max(0)) }

    /// Seconds until the grapple can be thrown again, with `grapple_cooldown` set. It counts from when the last one ended. 0 means ready.
    pub fn grapple_cooldown(&self) -> f64 { seconds((self.grapple_ready_tick - self.tick).max(0)) }

    /// Height of the feet above the last footing, which decides what a jump off a climb does.
    pub fn climb_height(&self) -> f64 { self.pos[1] - self.climb_base }

    /// Which wall-bounce zone the feet are in. Jump in [`ClimbZone::Green`].
    pub fn climb_zone(&self, params: &Params) -> ClimbZone {
        let h = self.climb_height();
        if params.wall_bounce == 0.0 { return ClimbZone::Neutral; }
        if h < params.bounce_low { ClimbZone::Mini } else if h <= params.bounce_high { ClimbZone::Green } else { ClimbZone::Neutral }
    }

    /// Where a grapple fired now would land, or `None` if out of range. Good for a crosshair.
    pub fn aim_grapple<W: World + ?Sized>(&self, yaw: f64, pitch: f64, params: &Params, world: &W) -> Option<Vec3> {
        if params.grapple == 0.0 { return None; }
        let eye = add(self.pos, [0.0, self.eye_height(), 0.0]);
        let t = world.trace(eye, add_scaled(eye, forward_vec(yaw, pitch), params.grapple_range), &Hull::POINT);
        t.normal.map(|_| t.end)
    }

    /// The wall you will touch within `seconds`. Lean the camera with it *before* contact.
    /// With `any`, includes walls that can't be run right now.
    pub fn predict_wall<W: World + ?Sized>(&self, params: &Params, world: &W, seconds: f64, any: bool) -> Option<WallAhead> {
        if self.grounded || self.wall.is_some() || self.grapple.is_some() { return None; }
        let t = self.trace(world, self.pos, add_scaled(self.pos, flat(self.vel), seconds));
        let n = t.normal?;
        let ok = if any { n[1].abs() < WALL_NORMAL } else { self.can_wall_run(params, world, n, t.end) };
        ok.then_some(WallAhead { normal: n, closeness: 1.0 - t.fraction })
    }

    /// Everything a renderer might want, as plain numbers for `rust/web`. src/movement.js reads them in this order.
    #[doc(hidden)]
    pub fn numbers(&self) -> [f64; 48] {
        const NOT_YET: f64 = f64::NAN;
        let mut out = [0.0; 48];
        let mut at = 0;
        let mut put = |values: &[f64]| { out[at..at + values.len()].copy_from_slice(values); at += values.len(); };
        let flag = |b: bool| if b { 1.0 } else { 0.0 };
        put(&self.pos);
        put(&self.vel);
        put(&[flag(self.grounded), flag(self.ducked), flag(self.sliding), self.air_jumps as f64]);
        put(&[self.tick as f64, self.step_offset, self.wall_turn, self.slide_ready_tick as f64, self.climb_base, self.jump_tick as f64]);
        put(&self.wall.map_or([0.0; 5], |w| [1.0, w.normal[0], w.normal[1], w.normal[2], w.start_tick as f64]));
        put(&self.last_wall.map_or([0.0; 5], |w| [1.0, w.normal[0], w.normal[1], w.normal[2], w.y]));
        put(&self.climb.map_or([0.0; 6], |c| [1.0, c.normal[0], c.normal[1], c.normal[2], c.start_tick as f64, c.y]));
        put(&self.mantle.map_or([0.0; 2], |m| [1.0, m.t]));
        put(&self.grapple.map_or([0.0; 12], |g| [1.0, g.point[0], g.point[1], g.point[2], g.start_tick as f64, g.travel as f64,
            g.attach_tick.map_or(NOT_YET, |t| t as f64), g.entry_rise, g.rope, g.base_speed, flag(g.closing), flag(g.reeled)]));
        put(&[self.wall_coyote_until as f64, self.grapple_ready_tick as f64]);
        out
    }

    fn advance<W: World + ?Sized>(&mut self, input: &Input, p: &Params, world: &W) {
        self.tick += 1;
        self.events.clear();
        self.step_offset = 0.0;
        self.wall_turn = 0.0;
        let (forward, right) = (forward_vec(input.yaw, 0.0), right_vec(input.yaw));
        let raw = add_scaled(scale(forward, input.forward), right, input.side);
        let c = &Ctx {
            input, p, world, forward, right,
            wish: norm(raw),
            wish_amount: len(raw).min(1.0),
            crouch_pressed: input.crouch && !self.crouch_was,
        };

        if let Some(m) = self.mantle { return self.mantle_move(c, m); }

        self.duck(c);
        self.grapple_input(c);
        self.jump(c);

        if p.slide == 0.0 { self.sliding = false; }
        if self.sliding && self.grounded { self.slide_forces(c); }
        self.end_slide_if_done(c);

        let gravity = GRAVITY * p.gravity_scale * self.gravity_factor(p);
        let was_grounded = self.grounded;
        if !self.grounded { self.vel[1] -= gravity * TICK * 0.5; }

        if self.grounded || self.wall.is_some() || self.climb.is_some() { self.launch = 0.0; }
        if let Some((g, attached)) = self.hooked() { self.grapple_move(c, g, attached); }
        else if let Some(climb) = self.climb { self.climb_move(c, climb); }
        else if let Some(wall) = self.wall { self.wall_move(c, wall); }
        else if self.grounded { self.ground_move(c); }
        else { self.air_move(c); }

        if !self.grounded && !was_grounded { self.vel[1] -= gravity * TICK * 0.5; }
        self.categorize(c, was_grounded);
        if self.jump_buffer > 0 { self.jump_buffer -= 1; }
    }

    // ------------------------------------------------------------ shared helpers

    fn emit(&mut self, kind: EventKind) {
        self.events.push(Event { kind, tick: self.tick, speed: len2(self.vel) });
    }

    fn trace<W: World + ?Sized>(&self, world: &W, from: Vec3, to: Vec3) -> Trace { world.trace(from, to, &self.hull()) }

    fn scale_flat(&mut self, k: f64) {
        self.vel[0] *= k;
        self.vel[2] *= k;
    }

    /// Move with velocity, sliding along whatever is hit. `on_hit` returns `Turned` if it changed the velocity itself.
    fn slide_move<W: World + ?Sized>(&mut self, c: &Ctx<W>, mut on_hit: impl FnMut(&mut Self, Vec3) -> Hit) {
        let mut primal = self.vel;
        let (mut planes, mut count) = ([ZERO; 4], 0);
        let (mut base, mut left) = (self.vel, TICK);
        for _ in 0..4 {
            if len(self.vel) <= 0.01 { return; }
            let t = self.trace(c.world, self.pos, add_scaled(self.pos, self.vel, left));
            if t.fraction > 0.0 {
                self.pos = t.end;
                base = self.vel;
                if t.fraction == 1.0 { return; }
            }
            let Some(normal) = t.normal else { self.vel = ZERO; return }; // embedded
            left *= 1.0 - t.fraction;
            match on_hit(self, normal) {
                Hit::Slide => {}
                Hit::Stop => return,
                Hit::Turned => { primal = self.vel; base = self.vel; count = 0; continue; }
            }
            if t.fraction > 0.0 { count = 0; }
            planes[count] = normal;
            count += 1;
            let planes = &planes[..count];
            let free = planes.iter().map(|&n| clip(base, n)).find(|&v| planes.iter().all(|&m| dot(v, m) >= -0.01));
            self.vel = match free {
                Some(v) => v,
                None if count == 2 => { let d = norm(cross(planes[0], planes[1])); scale(d, dot(d, base)) }
                None => ZERO,
            };
            if dot(self.vel, primal) <= 0.0 { self.vel = [0.0, self.vel[1], 0.0]; return; }
        }
    }

    fn slide_along<W: World + ?Sized>(&mut self, c: &Ctx<W>) { self.slide_move(c, |_, _| Hit::Slide); }

    /// Bend horizontal momentum toward wish. Used by lurch and the double jump.
    fn redirect(&mut self, wish: Vec3, from: Vec3, max_delta: f64, strength: f64, target_speed: f64) {
        if len(wish) == 0.0 { return; }
        let target = scale(norm(add_scaled(scale(from, 1.0 - strength), wish, target_speed * strength)), target_speed);
        let mut delta = sub(target, from);
        if len(delta) > max_delta { delta = scale(norm(delta), max_delta); }
        self.vel = add(self.vel, delta);
    }

    // ------------------------------------------------------------ crouch and slide

    fn duck<W: World + ?Sized>(&mut self, c: &Ctx<W>) {
        let late = self.tick - self.glide_jump_tick;
        if c.crouch_pressed && late <= if c.p.mantle_boost != 0.0 && c.p.mantle_jump != 0.0 { 4 } else { 8 } {
            self.emit(EventKind::SuperglideLate { ticks: late });
            self.glide_jump_tick = LONG_AGO;
        }
        if c.input.crouch {
            let pressed = !self.ducked;
            self.ducked = true;
            if pressed && self.grounded { self.start_slide(c.p, 0.0); }
        } else if self.ducked && !self.sliding && !c.world.trace(self.pos, self.pos, &Hull::STANDING).start_solid {
            self.ducked = false;
        }
    }

    /// `fall`: how fast you landed, or 0 on the ground. Landing crouched from a jump needs far less speed.
    fn start_slide(&mut self, p: &Params, fall: f64) {
        let speed = len2(self.vel);
        let needed = if fall > p.slide_air_fall { p.slide_air_speed.min(p.slide_start_speed) } else { p.slide_start_speed };
        if p.slide == 0.0 || self.sliding || speed < needed { return; }
        self.sliding = true;
        let mut boost = 0.0;
        if self.tick >= self.slide_ready_tick && speed > 0.0 {
            boost = clamp(p.slide_boost_cap - speed, 0.0, p.slide_boost);
            self.scale_flat((speed + boost) / speed);
        }
        // Every slide restarts the timer, so spamming slides never earns another boost.
        self.slide_ready_tick = self.tick + ticks(p.slide_cooldown);
        self.emit(EventKind::Slide { boost });
    }

    fn slide_forces<W: World + ?Sized>(&mut self, c: &Ctx<W>) {
        let p = c.p;
        let speed = len2(self.vel);
        let braking = (c.steering() && dot(self.vel, c.wish) < 0.0) || (!c.input.crouch && speed > p.slide_stand_speed);
        let kept = (speed * p.slide_decay.powf(TICK) - (if braking { p.slide_brake } else { p.slide_decel }) * TICK).max(0.0);
        self.scale_flat(if speed > 0.1 { kept / speed } else { 0.0 });
        let g = self.trace(c.world, self.pos, add(self.pos, [0.0, -4.0, 0.0]));
        if let Some(n) = g.normal {
            let f = n[1] * GRAVITY * p.gravity_scale * p.slide_slope * TICK;
            self.vel[0] += n[0] * f;
            self.vel[2] += n[2] * f;
        }
    }

    fn end_slide_if_done<W: ?Sized>(&mut self, c: &Ctx<W>) {
        if !self.sliding { return; }
        let speed = len2(self.vel);
        if !self.grounded || speed < c.p.slide_stop_speed || (!c.input.crouch && speed <= c.p.slide_stand_speed) { self.sliding = false; }
    }

    // ------------------------------------------------------------ jumping

    fn jump<W: World + ?Sized>(&mut self, c: &Ctx<W>) {
        let p = c.p;
        if c.input.jump_pressed { self.jump_buffer = p.jump_buffer_ticks as i32 + 1; }
        if self.jump_buffer == 0 { return; }

        if self.grapple.is_some() { // jump lets go
            self.let_go(p);
            self.jump_buffer = 0;
            return;
        }
        if let Some(climb) = self.climb { return self.climb_jump(c, climb); }
        if let Some(wall) = self.wall { return self.wall_jump(c, wall); }
        if self.tick <= self.wall_coyote_until {
            if let Some(wall) = self.wall_kick_info { return self.wall_jump(c, wall); }
        }
        if self.grounded || self.tick <= self.coyote_until { return self.ground_jump(p); }
        if !c.input.jump_pressed || p.double_jump == 0.0 || self.air_jumps <= 0 { return; }
        // Pressed a hair early? Save the press for the surface instead of spending the double jump.
        if p.jump_buffer_ticks > 0.0 {
            let t = self.trace(c.world, self.pos, add_scaled(self.pos, self.vel, p.jump_buffer_ticks * TICK));
            if let Some(n) = t.normal {
                if n[1] > GROUND_NORMAL || self.can_climb(c, n, t.end) || self.can_wall_run(p, c.world, n, t.end) { return; }
            }
        }
        self.air_jump(c);
    }

    fn took_off(&mut self) {
        self.grounded = false;
        self.sliding = false;
        self.jump_buffer = 0;
        self.coyote_until = -1;
        self.wall_coyote_until = -1;
        self.jump_tick = self.tick;
        self.wall_lift = true;
        self.launch = 0.0;
    }

    fn ground_jump(&mut self, p: &Params) {
        let mut height = if self.sliding { p.slide_jump_height } else { p.jump_height };
        let since_land = seconds(self.tick - self.land_tick);
        let hop = since_land < p.skip_time;
        if p.jump_fatigue != 0.0 {
            if self.fatigued { height = height.min(remap(since_land, 0.15, 0.75, 16.3, p.jump_height)); }
            self.fatigued = true;
        } else if hop {
            height *= p.skip_height_frac;
            let speed = len2(self.vel);
            if speed > p.skip_speed_retain { self.scale_flat(p.skip_speed_retain.max(speed - p.skip_speed_loss) / speed); }
        }
        let kind = if hop { EventKind::Hop } else if self.sliding { EventKind::SlideJump } else { EventKind::Jump };
        self.vel[1] = (2.0 * height * GRAVITY).sqrt();
        self.took_off();
        self.emit(kind);
    }

    fn air_jump<W: ?Sized>(&mut self, c: &Ctx<W>) {
        let p = c.p;
        self.air_jumps -= 1;
        let full = (2.0 * p.air_jump_height * GRAVITY).sqrt();
        if self.vel[1] > 0.0 && self.vel[1] * self.vel[1] >= (1.0 - p.air_jump_min_frac) * full * full {
            self.vel[1] += p.air_jump_min_frac.sqrt() * full;
        } else {
            self.vel[1] = full;
        }
        let h = flat(self.vel);
        self.redirect(c.wish, scale(norm(h), len(h).min(p.air_jump_horz)), 2.0 * p.air_jump_horz, 1.0, p.air_jump_horz);
        self.jump_buffer = 0;
        self.jump_tick = self.tick;
        self.wall_lift = true;
        self.emit(EventKind::DoubleJump);
    }

    // ------------------------------------------------------------ ground and air

    fn ground_move<W: World + ?Sized>(&mut self, c: &Ctx<W>) {
        let (p, wish) = (c.p, c.wish);
        self.vel[1] = 0.0;
        if self.sliding {
            if c.steering() { self.vel = accel_capped(self.vel, wish, len(self.vel), p.slide_steer); }
        } else {
            let push = if p.sprint_any_way != 0.0 { c.wish_amount } else { c.input.forward };
            let sprinting = !self.ducked && push > 0.5 && (c.input.sprint || p.auto_sprint != 0.0);
            let top = if self.ducked { p.crouch_speed } else if sprinting { p.sprint_speed } else { p.walk_speed } * c.wish_amount;
            // Linear friction. Along your input it only bites above top speed, so momentum bleeds instead of snapping.
            let (along, drop) = (dot(self.vel, wish), p.ground_decel * TICK);
            if along > top || !c.steering() {
                let l = len(self.vel);
                if l > 0.0 { self.vel = scale(self.vel, (l - drop).max(0.0) / l); }
            } else {
                let keep = scale(wish, along);
                let perp = sub(self.vel, keep);
                let l = len(perp);
                self.vel = if l > 0.0 { add_scaled(keep, perp, (l - drop).max(0.0) / l) } else { keep };
            }
            self.vel = accel_capped(self.vel, wish, top, p.ground_accel);
        }
        self.step_move(c);
    }

    fn step_move<W: World + ?Sized>(&mut self, c: &Ctx<W>) {
        let p = c.p;
        if len(self.vel) < 0.01 { return; }
        let (start, vel) = (self.pos, self.vel);
        let lift = [0.0, p.step_height, 0.0];
        self.slide_along(c);
        let (low_pos, low_vel) = (self.pos, self.vel);

        self.pos = self.trace(c.world, start, add(start, lift)).end;
        self.vel = vel;
        self.slide_along(c);
        let down = self.trace(c.world, self.pos, sub(self.pos, lift));
        if !down.start_solid { self.pos = down.end; }
        let far = |q: Vec3| (q[0] - start[0]).powi(2) + (q[2] - start[2]).powi(2);
        if down.normal.is_some_and(|n| n[1] < GROUND_NORMAL) || far(low_pos) >= far(self.pos) {
            self.pos = low_pos;
            self.vel = low_vel;
        }
        self.vel[1] = 0.0;

        // Stay glued when running down slopes and steps.
        let snap = self.trace(c.world, self.pos, sub(self.pos, lift));
        let Some(n) = snap.normal.filter(|n| !snap.start_solid && n[1] >= GROUND_NORMAL) else { return };
        self.pos = snap.end;
        let rise = self.pos[1] - start[1];
        if n[1] > 0.99 && rise.abs() > 1.0 {
            self.step_offset = rise;
            if self.sliding && rise > 0.0 {
                let speed = len2(self.vel);
                self.scale_flat(if speed > 0.0 { (speed - rise * p.slide_step_loss).max(0.0) / speed } else { 0.0 });
            }
        }
    }

    fn air_move<W: World + ?Sized>(&mut self, c: &Ctx<W>) {
        let p = c.p;
        if self.launch > 0.0 { // too much climb from a grapple eases off, at the rate extra speed does when running
            let ease = self.vel[1].max(0.0).min(self.launch.min(p.ground_decel * TICK));
            self.vel[1] -= ease;
            self.launch = if self.vel[1] > 0.0 { self.launch - ease } else { 0.0 };
        }
        if c.steering() {
            // The heart of air strafing: only speed ALONG your input is capped, so input at right angles
            // to your motion keeps adding speed while you turn.
            let top = p.air_speed_cap.min(p.sprint_speed * c.wish_amount);
            // The tiny margin stops rounding from deciding what happens once you sit exactly on the cap.
            if dot(self.vel, c.wish) < top - 1e-6 {
                self.vel = accel_along(self.vel, c.wish, top, p.air_accel);
            } else {
                let h = accel_capped(flat(self.vel), c.wish, len2(self.vel), p.air_redirect);
                self.vel = [h[0], self.vel[1], h[2]];
            }
            if c.input.lurch { self.lurch(c); }
        }
        self.slide_move(c, |s, n| if s.try_mantle(c, n) || s.try_climb(c, n) || s.try_wall_run(c, n) { Hit::Stop } else if s.duck_under(n) { Hit::Turned } else { Hit::Slide });
    }

    /// A ceiling that slopes down ahead of you steers you under it. Your speed over the ground is kept, not clipped.
    fn duck_under(&mut self, n: Vec3) -> bool {
        if n[1] > -GROUND_NORMAL || n[1] < -0.999 { return false; } // too steep to follow, or flat
        let down = -(self.vel[0] * n[0] + self.vel[2] * n[2]) / n[1];
        if down >= 0.0 || down >= self.vel[1] { return false; }
        self.vel[1] = down;
        true
    }

    fn lurch<W: ?Sized>(&mut self, c: &Ctx<W>) {
        let p = c.p;
        if p.lurch == 0.0 { return; }
        let strength = p.lurch_strength * remap(seconds(self.tick - self.jump_tick), p.lurch_full_until, p.lurch_zero_at, 1.0, 0.0);
        if strength <= 0.0 { return; }
        let h = flat(self.vel);
        self.redirect(c.wish, h, p.lurch_max * p.sprint_speed, strength, len(h));
        let turn = self.vel[0].atan2(self.vel[2]) - h[0].atan2(h[2]);
        let turn = turn.sin().atan2(turn.cos()).abs().to_degrees();
        if turn > 3.0 { self.emit(EventKind::Lurch { turn }); }
    }

    fn categorize<W: World + ?Sized>(&mut self, c: &Ctx<W>, was_grounded: bool) {
        let p = c.p;
        let flying = self.vel[1] > 140.0 || self.wall.is_some() || self.climb.is_some() || self.mantle.is_some() || self.hooked().is_some();
        let ground = (!flying)
            .then(|| self.trace(c.world, self.pos, add(self.pos, [0.0, -2.0, 0.0])))
            .filter(|t| t.normal.is_some_and(|n| n[1] >= GROUND_NORMAL));
        if let Some(t) = ground {
            self.pos = t.end;
            self.grounded = true;
            if !was_grounded {
                let fall_speed = -self.vel[1];
                self.land_tick = self.tick;
                self.refresh(p);
                self.wall_lift = false;
                self.wall_coyote_until = -1;
                self.vel[1] = 0.0;
                self.emit(EventKind::Land { fall_speed });
                if self.ducked { self.start_slide(p, fall_speed); }
            }
        } else {
            if was_grounded && self.grounded { // ran off an edge
                self.coyote_until = self.tick + ticks(p.coyote_time);
                self.fatigued = false;
            }
            self.grounded = false;
        }
    }

    /// Footing gives back the double jump and forgets walls.
    fn refresh(&mut self, p: &Params) {
        self.air_jumps = p.air_jumps as i32;
        self.last_wall = None;
        self.last_climb = None;
    }

    // ------------------------------------------------------------ wall running

    fn gravity_factor(&self, p: &Params) -> f64 {
        if self.climb.is_some() { return 0.0; } // climbing does its own slipping
        if let Some(w) = self.wall { return clamp(seconds(self.tick - w.start_tick) / p.wall_gravity_ramp, 0.0, 1.0); }
        if let Some((_, attached)) = self.hooked() { return lerp(p.grapple_grav_max, p.grapple_grav_min, self.pull_ramp(p, attached)); }
        1.0
    }

    fn can_wall_run<W: World + ?Sized>(&self, p: &Params, world: &W, n: Vec3, pos: Vec3) -> bool {
        if p.wall_run == 0.0 || n[1].abs() > WALL_NORMAL || !wall_at(world, p, pos, n, 24.0) { return false; }
        // Same wall again only from lower than last time, or one wall would be an endless ladder.
        if self.last_wall.is_some_and(|w| dot(w.normal, n) > 0.9 && pos[1] >= w.y) { return false; }
        self.trace(world, pos, add(pos, [0.0, -p.step_height, 0.0])).normal.is_none() && wide_enough(world, p, n, pos) // not too close to the floor
    }

    /// Moving along a wall more than into it? Then forward keeps you running, unless you look almost straight at it.
    fn keeps_running<W: ?Sized>(&self, c: &Ctx<W>, n: Vec3) -> bool {
        let into = dot(self.vel, n);
        let along = len(flat(sub(self.vel, scale(n, into))));
        along > -into && -dot(c.forward, n) <= c.p.wall_up_angle.to_radians().cos()
    }

    /// Called on airborne contact.
    fn try_wall_run<W: World + ?Sized>(&mut self, c: &Ctx<W>, n: Vec3) -> bool {
        let p = c.p;
        if self.grapple.is_some() || c.input.crouch || !self.can_wall_run(p, c.world, n, self.pos) { return false; }
        if p.climb != 0.0 && -dot(c.forward, n) >= FACING && !self.keeps_running(c, n) { return false; } // that's a climb, and it may be used up
        let entry_speed = len2(self.vel);
        self.vel = clip(self.vel, n);
        if self.wall_lift {
            self.vel[1] += clamp(p.wall_up_boost - self.vel[1], 0.0, p.wall_up_boost);
            self.wall_lift = false;
        }
        self.wall = Some(WallRun { normal: n, from: None, start_tick: self.tick, entry_speed, push_ticks: 0 });
        self.last_wall = Some(Touched { normal: n, y: self.pos[1] });
        self.air_jumps = p.air_jumps as i32;
        self.emit(EventKind::WallStart);
        true
    }

    fn leave_wall(&mut self, reason: &'static str, push: f64, coyote: i64) {
        let Some(wall) = self.wall.take() else { return };
        self.wall_kick_info = Some(wall);
        self.vel = add_scaled(self.vel, wall.normal, push);
        self.wall_coyote_until = self.tick + coyote;
        self.emit(EventKind::WallEnd { reason });
    }

    fn wall_move<W: World + ?Sized>(&mut self, c: &Ctx<W>, wall: WallRun) {
        let (p, input, n) = (c.p, c.input, wall.normal);
        let (age, coyote) = (seconds(self.tick - wall.start_tick), ticks(p.coyote_time));
        if input.crouch { self.leave_wall("crouch", p.wall_fall_away, 1); return self.slide_along(c); }
        if age > p.wall_time { self.leave_wall("time", p.wall_fall_away, coyote); return self.slide_along(c); }
        let push_ticks = if dot(c.wish, n) > 0.707 { wall.push_ticks + 1 } else { 0 };
        self.wall = Some(WallRun { push_ticks, ..wall });
        if push_ticks > 3 { self.leave_wall("pushed off", p.wall_fall_away, coyote); return self.slide_along(c); }

        let (mut slip, mut vf) = (1.0, p.wall_friction);
        if self.vel[1] < 0.0 {
            slip = remap(age, p.wall_slip_start, p.wall_slip_start + p.wall_slip_time, 1.0, 0.0);
            if !c.steering() { vf *= 0.3; }
        }
        self.scale_flat((1.0 - p.wall_friction * TICK).max(0.0));
        self.vel[1] *= (1.0 - vf * slip * TICK).max(0.0);

        // Facing the wall, forward means up. Facing along it, forward means along plus a little up.
        let facing = -dot(c.forward, n);
        let mut want;
        if facing > p.wall_up_angle.to_radians().cos() || facing < -0.707 {
            let side = norm(sub(c.right, scale(n, dot(c.right, n))));
            want = add_scaled(scale(side, input.side), UP, sign(facing) * input.forward);
        } else {
            // Looking well into the wall, the way you're already going counts for more than the view.
            let going = flat(self.vel);
            let ahead = if facing > 0.707 && len(going) > 50.0 { going } else { c.forward };
            want = scale(norm(sub(ahead, scale(n, dot(ahead, n)))), input.forward);
            if input.forward > 0.0 { want[1] += input.forward * p.wall_up_push; }
            if input.side * dot(c.right, n) < 0.0 { want[1] += input.side.abs(); }
        }
        let h = flat(want);
        let amount = len(h).min(1.0);
        if amount > 0.0 {
            self.vel = accel_along(self.vel, norm(h), amount * if input.forward < 0.0 { 50.0 } else { p.wall_speed }, p.wall_accel);
        }
        if want[1] != 0.0 {
            self.vel = accel_along(self.vel, [0.0, sign(want[1]), 0.0], want[1].abs().min(1.0) * p.wall_speed_up, p.wall_accel_up * slip);
        }

        // Momentum holds you up: you rise, level off, and only sink once you slow down, let go of forward or start to slip.
        if input.forward > 0.0 {
            let speed = len(flat(sub(self.vel, scale(n, dot(self.vel, n)))));
            let hold = p.wall_hold * remap(speed, 100.0, 250.0, 0.0, 1.0) * remap(age, p.wall_slip_start, p.wall_slip_start + p.wall_slip_time, 1.0, 0.0);
            let sink = -HOLD_SINK * (1.0 - hold);
            if hold > 0.0 && self.vel[1] < sink { self.vel[1] = (self.vel[1] + HOLD_GRIP * TICK).min(sink); }
        }

        // Brake at the lip so a climbing arc doesn't carry you over the top by accident.
        if self.vel[1] > 0.0 && !wall_at(c.world, p, self.pos, n, 40.0) {
            if self.try_mantle(c, n) { return; }
            self.vel[1] = (self.vel[1] - 3000.0 * TICK).max(0.0);
        }

        self.vel = sub(self.vel, scale(n, dot(self.vel, n)));
        self.slide_move(c, |s, hit| {
            if hit[1] >= GROUND_NORMAL { s.wall = None; }
            let Some(w) = s.wall else { return Hit::Slide }; // the floor can end the run and a corner follow in the same tick
            let bend = dot(hit, w.normal);
            if hit[1].abs() >= WALL_NORMAL || bend <= 0.5 || bend >= 0.9999 || !real_face(c.world, p, hit, s.pos) { return Hit::Slide; }
            s.turn_onto(hit, Some(w.normal)); // inside curve
            Hit::Turned
        });
        let Some(wall) = self.wall else { return };

        // Hug the wall, following outside curves too.
        let t = self.trace(c.world, self.pos, add_scaled(self.pos, wall.normal, -p.wall_stick_dist));
        match t.normal.filter(|m| m[1].abs() < WALL_NORMAL && dot(*m, wall.normal) > 0.5) {
            Some(m) => {
                // Just past an inside bend the panel you left is still in reach. Turning back onto it would stall you there.
                if wall.from.is_some_and(|f| dot(m, f) > 0.9999) { return; }
                let bends = dot(m, wall.normal) < 0.9999;
                if bends && !real_face(c.world, p, m, t.end) { return; } // a corner, not more curve: carry straight on, and off the end if this is it
                self.pos = t.end;
                if bends { self.turn_onto(m, None); }
            }
            None => self.leave_wall("ran out", 0.0, coyote),
        }
    }

    /// Carry speed around a bend rather than losing it to the corner.
    fn turn_onto(&mut self, n: Vec3, from: Option<Vec3>) {
        let (speed, y) = (len2(self.vel), self.vel[1]);
        let along = norm(flat(sub(self.vel, scale(n, dot(self.vel, n)))));
        self.vel = [along[0] * speed, y, along[2] * speed];
        if let Some(w) = &mut self.wall {
            let was = w.normal;
            self.wall_turn += (was[2] * n[0] - was[0] * n[2]).atan2(was[0] * n[0] + was[2] * n[2]);
            w.normal = n;
            w.from = from;
        }
        if let Some(w) = &mut self.last_wall { w.normal = n; }
    }

    fn wall_jump<W: ?Sized>(&mut self, c: &Ctx<W>, wall: WallRun) {
        let (p, n) = (c.p, wall.normal);
        let mut out = p.wall_jump_out;
        let (look, into) = (dot(c.forward, n), dot(c.wish, n));
        if look < 0.0 && into < 0.0 { out *= lerp(1.0, 0.2, look * into); } // jumping straight into the wall is weak
        let impulse = clip(scale(c.wish, p.wall_jump_input), n);
        let impulse = add_scaled(impulse, n, (out - dot(impulse, n)).max(0.0));
        self.vel = add(self.vel, impulse);
        self.vel[1] += clamp(p.wall_jump_up - self.vel[1], 0.0, 1.5 * p.wall_jump_up);
        let held = self.tick - wall.start_tick;
        self.wall = None;
        self.took_off();
        let gain = len2(self.vel) - wall.entry_speed;
        self.emit(if held <= 5 { EventKind::WallKick { ticks: held, gain } } else { EventKind::WallJump { ticks: held, gain } });
    }

    // ------------------------------------------------------------ climbing and wall bounce
    //
    // Every climb happens inside a band of height that starts at your last footing (climb_base):
    //   0-19 mini-bounce, 19-47 "green zone" for real wall bounces, up to 147 plain climbing.
    // Jumping low in the green zone launches highest. Each detach lowers the band, so one wall is not an endless ladder.

    fn can_climb<W: World + ?Sized>(&self, c: &Ctx<W>, n: Vec3, pos: Vec3) -> bool {
        if c.p.climb == 0.0 || self.ducked || n[1].abs() > WALL_NORMAL || -dot(c.forward, n) < FACING { return false; }
        if pos[1] > self.climb_base + c.p.climb_cutoff { return false; }
        if self.keeps_running(c, n) && self.can_wall_run(c.p, c.world, n, pos) { return false; }
        !self.last_climb.is_some_and(|l| dot(l.normal, n) > REGRAB && pos[1] >= l.y) && wide_enough(c.world, c.p, n, pos)
    }

    fn try_climb<W: World + ?Sized>(&mut self, c: &Ctx<W>, n: Vec3) -> bool {
        if self.grapple.is_some() || !self.can_climb(c, n, self.pos) { return false; }
        self.vel = clip(self.vel, n);
        self.climb = Some(Climb { normal: n, start_tick: self.tick, y: self.pos[1] });
        self.last_climb = Some(Touched { normal: n, y: self.pos[1] });
        self.air_jumps = c.p.air_jumps as i32;
        self.emit(EventKind::ClimbStart);
        true
    }

    fn leave_climb(&mut self, p: &Params, reason: &'static str) {
        self.climb = None;
        self.fatigued = false;
        self.climb_base -= p.climb_penalty;
        self.emit(EventKind::ClimbEnd { reason });
    }

    fn climb_move<W: World + ?Sized>(&mut self, c: &Ctx<W>, climb: Climb) {
        let (p, input, n, g) = (c.p, c.input, climb.normal, GRAVITY * c.p.gravity_scale);
        if c.crouch_pressed { self.leave_climb(p, "crouch"); return self.slide_along(c); }
        if input.forward < -0.3 { self.leave_climb(p, "back"); return self.slide_along(c); }
        if -dot(c.forward, n) < FACING {
            self.climb = None;
            self.climb_base -= p.climb_penalty;
            if !self.try_wall_run(c, n) { self.slide_along(c); } // turned along the wall: run it if that's allowed
            return;
        }

        let side = norm(flat(sub(c.right, scale(n, dot(c.right, n)))));
        let (into, by) = (-dot(c.wish, n), p.climb_accel * TICK);
        let rising = input.forward > 0.1;
        let sideways = !rising && input.side.abs() > 0.1;
        let (mut across, mut up) = (dot(self.vel, side), self.vel[1]);
        if rising || sideways {
            let target = input.side * if rising { p.climb_side_up } else { p.climb_side };
            // Speed you brought with you along the wall is kept, not clipped.
            if across.abs() < target.abs() || across * target < 0.0 { across = approach(across, target, by); }
        }
        if rising && into > 0.0 {
            let target = p.climb_speed * input.forward.min(1.0);
            up = if up < target { target.min(up + by) } else { target.max(up - g * TICK) };
        } else if rising {
            up = approach(up, -p.climb_speed, by);
        } else if sideways && into > -0.02 {
            up = if up > 0.0 { (up - g * TICK).max(0.0) } else { (up + by).min(0.0) };
        } else {
            up -= g * p.climb_slip * TICK;
        }
        self.vel = add(scale(side, across), [0.0, up, 0.0]);

        if self.try_mantle(c, n) { return; }
        let mut floor = false;
        self.slide_move(c, |_, hit| { floor |= hit[1] >= GROUND_NORMAL; Hit::Slide });
        if floor { self.climb = None; return; }

        let y = self.pos[1];
        if up > 0.0 && (y > climb.y + p.climb_reach || y > self.climb_base + p.climb_cutoff) {
            self.leave_climb(p, "top");
            self.vel[1] = self.vel[1].max((2.0 * p.climb_end_boost * g).sqrt());
            return;
        }
        if seconds(self.tick - climb.start_tick) > p.climb_hang && self.vel[1] < 10.0 { return self.leave_climb(p, "time"); }
        let t = self.trace(c.world, self.pos, add_scaled(self.pos, n, -p.wall_stick_dist));
        match t.normal.filter(|m| dot(*m, n) > REGRAB) {
            Some(normal) => { self.pos = t.end; self.climb = Some(Climb { normal, ..climb }); }
            None => { self.climb = None; self.emit(EventKind::ClimbEnd { reason: "ran out" }); }
        }
    }

    fn climb_jump<W: ?Sized>(&mut self, c: &Ctx<W>, climb: Climb) {
        let (p, n, g) = (c.p, climb.normal, GRAVITY * c.p.gravity_scale);
        let (zone, height) = (self.climb_zone(p), self.climb_height());
        let kick = zone == ClimbZone::Mini && c.crouch_pressed;
        let rise = match zone {
            ClimbZone::Mini => p.bounce_mini_rise,
            ClimbZone::Green => remap(height, p.bounce_low, p.bounce_high, p.bounce_rise, p.bounce_rise_top),
            ClimbZone::Neutral => 0.0, // keeps whatever you had
        };
        let small = zone == ClimbZone::Mini && !kick;
        let mut out = if small { p.bounce_mini_out } else { p.bounce_out };
        out *= 1.0 - 0.9 * (-dot(c.wish, n)).max(0.0); // still holding toward the wall: you go up, not away
        let along = sub(c.wish, scale(n, dot(c.wish, n)));
        self.vel = add_scaled(add_scaled(self.vel, n, out - dot(self.vel, n)), along, p.bounce_input);
        if rise != 0.0 { self.vel[1] = self.vel[1].max((2.0 * rise * g).sqrt()); }
        self.climb = None;
        self.climb_base -= p.climb_penalty * if small { 1.0 } else { 2.0 };
        self.took_off();
        self.fatigued = true;
        self.emit(match zone {
            ClimbZone::Green => EventKind::WallBounce { height, rise },
            ClimbZone::Mini => EventKind::MiniBounce { height, rise, kick },
            ClimbZone::Neutral => EventKind::WallPush { height },
        });
    }

    // ------------------------------------------------------------ mantle and superglide

    fn try_mantle<W: World + ?Sized>(&mut self, c: &Ctx<W>, n: Vec3) -> bool {
        let p = c.p;
        if p.mantle == 0.0 || n[1].abs() > WALL_NORMAL || dot(c.wish, n) > -0.5 || dot(c.forward, n) > -0.5 { return false; }
        let reach = [0.0, p.mantle_reach, 0.0];
        let over = add(add_scaled(self.pos, n, -20.0), reach);
        let rise = self.trace(c.world, self.pos, add(self.pos, reach));
        if rise.fraction < 1.0 || self.trace(c.world, over, over).start_solid { return false; }
        let top = self.trace(c.world, over, sub(over, reach));
        if !top.normal.is_some_and(|m| m[1] >= GROUND_NORMAL) { return false; }
        let exit = scale(n, -p.sprint_speed.min(p.walk_speed.max(len2(self.vel))));
        self.mantle = Some(Mantle { from: self.pos, to: top.end, t: 0.0, exit, jump_tick: None, told: false });
        self.wall = None;
        self.climb = None;
        self.jump_buffer = 0; // a press saved for the landing isn't one for the ledge
        self.emit(EventKind::Mantle);
        true
    }

    fn mantle_move<W: ?Sized>(&mut self, c: &Ctx<W>, mut m: Mantle) {
        let p = c.p;
        let gliding = p.superglide != 0.0;
        let in_window = m.t >= 0.5 && (1.0 - m.t) * p.mantle_time <= p.glide_window + 1e-6;
        let told = m.told;
        let mut miss = |s: &mut Self, reason| { s.emit(EventKind::SuperglideMiss { reason }); m.told = true; };
        if gliding {
            if c.input.jump_pressed && m.jump_tick.is_none() {
                if !in_window {
                    miss(self, "jumped too early in the mantle");
                } else {
                    if c.crouch_pressed { miss(self, "jump and crouch on the same tick"); }
                    m.jump_tick = Some(self.tick);
                }
            } else if c.crouch_pressed && !told {
                match m.jump_tick {
                    Some(jumped) => return self.superglide(c, &m, self.tick - jumped),
                    None if in_window => miss(self, "crouched before jumping"),
                    None => {}
                }
            }
        } else if c.input.jump_pressed && in_window {
            m.jump_tick = Some(self.tick);
        }

        if let Some(jumped) = m.jump_tick {
            if m.told || !gliding || (self.tick - jumped) as f64 >= p.glide_gap { // no superglide: boost, or a plain jump off the ledge
                self.glide_jump_tick = if m.told { LONG_AGO } else { jumped };
                if p.mantle_jump != 0.0 {
                    if p.mantle_boost != 0.0 { return self.mantle_boost(c, &m); }
                    self.leave_mantle(p, &m);
                    return self.ground_jump(p);
                }
                m.jump_tick = None; // the press does nothing: finish the mantle
                m.told = true;
            }
        }

        m.t = (m.t + TICK / p.mantle_time).min(1.0);
        let (up, across) = ((m.t / 0.5).min(1.0), clamp((m.t - 0.5) / 0.5, 0.0, 1.0)); // rise first, then over
        self.pos = [lerp(m.from[0], m.to[0], across), lerp(m.from[1], m.to[1], up), lerp(m.from[2], m.to[2], across)];
        self.vel = ZERO;
        self.mantle = Some(m);
        if m.t == 1.0 && m.jump_tick.is_none() {
            self.leave_mantle(p, &m);
            self.grounded = true;
            self.last_wall = None;
            self.last_climb = None;
        }
    }

    fn leave_mantle(&mut self, p: &Params, m: &Mantle) {
        self.pos = m.to;
        self.climb_base = m.to[1]; // the ledge was footing
        self.vel = m.exit;
        self.mantle = None;
        self.land_tick = LONG_AGO;
        self.fatigued = false;
        self.air_jumps = p.air_jumps as i32;
    }

    /// The one-press way off a ledge. Doesn't touch the slide boost's cooldown, but there's no lurching until the next jump.
    fn mantle_boost<W: ?Sized>(&mut self, c: &Ctx<W>, m: &Mantle) {
        let p = c.p;
        let dir = if c.steering() { c.wish } else { norm(m.exit) };
        let base = if c.input.sprint || p.auto_sprint != 0.0 { p.sprint_speed } else { p.walk_speed };
        let speed = p.mantle_boost_speed.max(base).max(len2(m.exit));
        self.pos = m.to;
        self.climb_base = m.to[1]; // the ledge was footing
        self.mantle = None;
        self.vel = [dir[0] * speed, (2.0 * p.mantle_boost_height * GRAVITY).sqrt(), dir[2] * speed];
        self.refresh(p);
        self.fatigued = p.jump_fatigue != 0.0;
        self.took_off();
        self.jump_tick = LONG_AGO;
        self.emit(EventKind::MantleBoost);
    }

    /// Slide boost and jump in one instant, with no ground friction in between. That is the whole trick.
    fn superglide<W: ?Sized>(&mut self, c: &Ctx<W>, m: &Mantle, gap: i64) {
        let p = c.p;
        let dir = if c.steering() { c.wish } else { norm(m.exit) };
        let base = if c.input.sprint || p.auto_sprint != 0.0 { p.sprint_speed.max(len2(m.exit)) } else { p.walk_speed };
        let speed = base.max(p.slide_boost_cap.min(base + p.slide_boost));
        self.pos = m.to;
        self.climb_base = m.to[1]; // the ledge was footing
        self.mantle = None;
        self.vel = [dir[0] * speed, (2.0 * p.jump_height * GRAVITY).sqrt(), dir[2] * speed];
        self.ducked = true;
        self.refresh(p);
        self.fatigued = false;
        self.slide_ready_tick = self.tick + ticks(p.slide_cooldown);
        self.took_off();
        self.emit(EventKind::Superglide { gap });
    }

    // ------------------------------------------------------------ grapple

    /// The grapple and the tick it attached, once it has.
    fn hooked(&self) -> Option<(Grapple, i64)> { self.grapple.and_then(|g| g.attach_tick.map(|t| (g, t))) }
    fn pull_ramp(&self, p: &Params, attached: i64) -> f64 { clamp(seconds(self.tick - attached) / p.grapple_ramp_time, 0.0, 1.0) }
    fn chest(&self) -> Vec3 { add(self.pos, [0.0, PULL_HEIGHT, 0.0]) }

    fn end_grapple(&mut self, p: &Params) {
        if let Some(g) = self.grapple.filter(|g| g.attach_tick.is_some()) {
            self.climb_base = self.pos[1];
            self.last_climb = None;
            // Forward speed is yours to run off or slide with. Only part of the climb it added stays.
            self.launch = (self.vel[1] - g.entry_rise).max(0.0) * (1.0 - p.grapple_launch);
        }
        self.grapple = None;
        self.grapple_ready_tick = self.tick + ticks(p.grapple_cooldown);
    }

    fn let_go(&mut self, p: &Params) {
        let hooked = self.hooked().is_some();
        self.end_grapple(p);
        if hooked { self.emit(EventKind::GrappleRelease); }
    }

    fn grapple_input<W: World + ?Sized>(&mut self, c: &Ctx<W>) {
        let p = c.p;
        if p.grapple == 0.0 {
            if self.grapple.is_some() { self.let_go(p); }
            return;
        }
        if c.input.grapple_pressed {
            if self.grapple.is_some() { return self.let_go(p); }
            if self.tick < self.grapple_ready_tick { return; }
            let Some(point) = self.aim_grapple(c.input.yaw, c.input.pitch, p, c.world) else { return self.emit(EventKind::GrappleMiss) };
            let travel = ticks(len(sub(point, self.pos)) / p.grapple_hook_speed);
            self.grapple = Some(Grapple { point, start_tick: self.tick, travel, attach_tick: None, base_speed: 0.0, entry_rise: 0.0, rope: 0.0, closing: false, reeled: false, slow_ticks: 0, blocked_ticks: 0 });
        }
        let Some(mut g) = self.grapple else { return };
        if g.attach_tick.is_none() && self.tick - g.start_tick >= g.travel {
            g.attach_tick = Some(self.tick);
            g.base_speed = dot(self.vel, norm(sub(g.point, self.chest()))).max(0.0);
            g.entry_rise = self.vel[1].max(0.0);
            g.rope = len(sub(g.point, self.chest())) - p.grapple_tug;
            self.grapple = Some(g);
            self.wall = None;
            self.climb = None;
            if self.grounded {
                self.vel[1] = self.vel[1].max(180.0);
                self.grounded = false;
                self.sliding = false;
            }
            self.air_jumps = p.air_jumps as i32;
            self.wall_lift = true;
            self.emit(EventKind::GrappleStart);
        }
    }

    fn grapple_move<W: World + ?Sized>(&mut self, c: &Ctx<W>, mut g: Grapple, attached: i64) {
        let (p, input) = (c.p, c.input);
        let to = sub(g.point, self.chest());
        let (dist, dir) = (len(to), norm(to));
        let along = dot(self.vel, dir);
        let target = g.base_speed + lerp(p.grapple_ramp_min, p.grapple_pull, self.pull_ramp(p, attached));

        // Pull only touches speed toward the hook. Sideways momentum survives, which is where swings come from.
        if p.grapple_spring > 0.0 {
            // A rope on a winch. It pulls only when stretched, harder the further it stretches; when you outrun it, it hangs slack.
            // Past the pull limit it slips, so a long stretch can't build up a catapult.
            g.rope = (g.rope - target * TICK).max(dist - p.grapple_pull_accel / p.grapple_spring).max(0.0);
            let stretch = dist - g.rope;
            if stretch > 0.0 {
                let pull = (stretch * p.grapple_spring + (target - along) * p.grapple_damp).max(0.0).min(p.grapple_pull_accel);
                self.vel = add_scaled(self.vel, dir, pull * TICK);
            }
        } else if along < target {
            self.vel = add_scaled(self.vel, dir, (target - along).min(p.grapple_pull_accel * TICK));
        }
        if c.steering() {
            let look = norm(add_scaled(scale(forward_vec(input.yaw, input.pitch), input.forward), c.right, input.side));
            self.vel = accel_along(self.vel, look, p.grapple_air_speed * c.wish_amount, p.grapple_air_accel);
        } else {
            let keep = scale(dir, dot(self.vel, dir));
            let sideways = sub(self.vel, keep);
            let l = len(sideways);
            if l > 0.0 { self.vel = add_scaled(keep, sideways, (l - p.grapple_decel * TICK).max(0.0) / l); }
        }

        let mut against = false; // pressed on the wall the hook is in
        self.slide_move(c, |s, n| {
            against |= n[1].abs() < 0.3 && dot(sub(g.point, s.chest()), n).abs() < 40.0;
            Hit::Slide
        });

        let now = sub(g.point, self.chest());
        // The wall can keep you from ever reaching the hook. Once you slide past it, let go, or the rope hauls you back the way you came.
        let closing = dot(self.vel, norm([now[0], 0.0, now[2]]));
        if closing > 100.0 { g.closing = true; }
        // The same goes for being pulled up over the top of it.
        let toward = dot(self.vel, norm(now));
        if toward > 100.0 { g.reeled = true; }
        let over = g.reeled && now[1] < 0.0 && self.vel[1] > 0.0 && toward < -100.0;
        let passed = against && toward < 0.0 && (over || (g.closing && closing < -100.0));
        let eye = add(self.pos, [0.0, self.eye_height(), 0.0]);
        let sight = c.world.trace(eye, add_scaled(eye, sub(g.point, eye), 0.95), &Hull::POINT);
        g.blocked_ticks = if sight.fraction < 1.0 { g.blocked_ticks + 1 } else { 0 };
        g.slow_ticks = if len(self.vel) < 250.0 { g.slow_ticks + 1 } else { 0 };
        self.grapple = Some(g);
        let arrived = len(now) < p.grapple_detach;
        if arrived {
            let speed = len(self.vel);
            let kept = speed.min(p.grapple_loss_floor).max(speed - p.grapple_loss);
            if speed > 0.0 { self.vel = scale(self.vel, kept / speed); }
            self.vel[1] = self.vel[1].max((self.vel[1] + p.grapple_detach_up).min(p.grapple_detach_up));
        }
        if arrived || passed || dot(self.vel, norm(now)) < -500.0 || seconds(g.slow_ticks as i64) > 1.5 || g.blocked_ticks > 12 || len(now) > p.grapple_range * 1.3 {
            self.end_grapple(p);
            self.emit(EventKind::GrappleEnd { reason: if arrived { "arrived" } else if passed { "passed" } else { "broke" } });
        }
    }
}

/// Accelerate toward wish without ever raising total speed beyond max(wish_speed, current).
fn accel_capped(vel: Vec3, wish: Vec3, wish_speed: f64, accel: f64) -> Vec3 {
    if wish_speed - dot(vel, wish) <= 0.0 { return vel; }
    let cap = wish_speed.max(len(vel));
    let v = add_scaled(vel, wish, accel * TICK);
    let l = len(v);
    if l > cap { scale(v, cap / l) } else { v }
}

/// Quake-style accelerate: only the component along wish is capped.
fn accel_along(vel: Vec3, wish: Vec3, wish_speed: f64, accel: f64) -> Vec3 {
    let room = wish_speed - dot(vel, wish);
    if room <= 0.0 { vel } else { add_scaled(vel, wish, room.min(accel * TICK)) }
}

fn clip(v: Vec3, n: Vec3) -> Vec3 { add_scaled(v, n, -dot(v, n).min(0.0)) }

/// Is this face wide enough to run or climb, rather than the thin end of a wall? Looks both ways at knee height.
fn wide_enough<W: World + ?Sized>(world: &W, p: &Params, n: Vec3, pos: Vec3) -> bool {
    (-4..=4).filter(|&i| wall_at(world, p, add_scaled(pos, [-n[2], 0.0, n[0]], i as f64 * 12.0), n, 24.0)).count() > 3
}

/// Does the wall really have a face pointing this way? Your box can also touch a corner at an angle that no face has.
/// Only looks close by, or it finds the panel you left. One look can graze a corner, so it takes two. The second row is for
/// running along the top edge, where knee height is over the wall.
fn real_face<W: World + ?Sized>(world: &W, p: &Params, n: Vec3, pos: Vec3) -> bool {
    [24.0, 2.0].into_iter().any(|h| {
        (-4..=4).filter(|&i| {
            let from = add(add_scaled(pos, [-n[2], 0.0, n[0]], i as f64 * 6.0), [0.0, h, 0.0]);
            world.trace(from, add_scaled(from, n, -(24.0 + p.wall_stick_dist)), &Hull::POINT).normal.is_some_and(|hit| dot(hit, n) > 0.999)
        }).nth(1).is_some()
    })
}

/// Is there still wall at this height above the feet?
fn wall_at<W: World + ?Sized>(world: &W, p: &Params, pos: Vec3, n: Vec3, height: f64) -> bool {
    let from = add(pos, [0.0, height, 0.0]);
    world.trace(from, add_scaled(from, n, -(24.0 + p.wall_stick_dist)), &Hull::POINT).fraction < 1.0
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{Brush, BrushWorld, Kind};

    /// Hanging in the air with the hook just attached to a wall 1000 ahead.
    fn hooked(params: &Params, vel: Vec3) -> (Player, BrushWorld) {
        let world = BrushWorld::new(vec![Brush::block([0.0, 0.0, -1000.0], [400.0, 1000.0, 40.0], Kind::Wall)]);
        let mut s = Player::new([0.0, 500.0, 0.0]);
        s.vel = vel;
        s.step(&Input { grapple_pressed: true, ..Default::default() }, params, &world);
        while s.hooked().is_none() { s.step(&Input::default(), params, &world); }
        (s, world)
    }

    #[test]
    fn the_rope_pulls_when_stretched_hangs_slack_when_outrun_and_never_pushes() {
        let gain = |stretch: f64, p: &Params| { // speed toward the hook gained in one tick
            let (mut s, world) = hooked(p, ZERO);
            let g = s.grapple.as_mut().unwrap();
            g.rope = len(sub(g.point, add(s.pos, [0.0, PULL_HEIGHT, 0.0]))) - stretch;
            s.vel = ZERO;
            s.step(&Input::default(), p, &world);
            -s.vel[2]
        };
        let p = Params::default();
        assert!(gain(100.0, &p) > gain(50.0, &p) + 10.0, "more stretch, more pull");
        assert!(gain(-100.0, &p).abs() < 1.0, "slack");
        assert!((gain(5000.0, &p) - p.grapple_pull_accel / 60.0).abs() < 2.0, "a huge stretch is capped");
        assert!(gain(-100.0, &Params { grapple_spring: 0.0, ..p.clone() }) > 0.0, "0 is the plain winch");
        let (mut s, world) = hooked(&p, ZERO);
        s.grapple.as_mut().unwrap().rope = 900.0;
        s.vel = [0.0, 0.0, -1500.0];
        for _ in 0..5 { s.step(&Input::default(), &p, &world); }
        assert!(-s.vel[2] > 1490.0, "slack rope braked: {}", s.vel[2]);
    }

    #[test]
    fn a_climb_you_brought_to_the_grapple_is_yours_to_keep() {
        let rise = |keep: f64, entry_rise: f64| {
            let p = Params { grapple_launch: keep, ..Params::default() };
            let (mut s, world) = hooked(&p, [0.0, 0.0, -500.0]);
            s.grapple.as_mut().unwrap().entry_rise = entry_rise;
            s.vel = [0.0, 900.0, 700.0];
            s.step(&Input { jump_pressed: true, ..Default::default() }, &p, &world);
            let (from, mut top) = (s.pos[1], s.pos[1]);
            for _ in 0..90 { s.step(&Input::default(), &p, &world); top = top.max(s.pos[1]); }
            top - from
        };
        assert!((rise(0.0, 900.0) - rise(1.0, 0.0)).abs() < 1.0);
        assert!(rise(1.0, 0.0) > rise(0.0, 0.0) * 1.3);
    }
}
