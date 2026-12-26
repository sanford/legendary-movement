//! One practice session: the player, the camera and what the HUD shows. No window needed, so it can be tested.
use legendary_movement::practice::{self, STATIONS};
use legendary_movement::{forward_vec, right_vec, BrushWorld, EventKind, Input, Params, Player, State, Vec3, TICK};
use std::collections::VecDeque;

use crate::render::View;

pub const HISTORY: usize = 480;
const TRAIL: usize = 1500;

/// Speed at one tick, and what happened then if it is worth marking on the graph.
#[derive(Clone, Copy)]
pub struct Sample { pub speed: f64, pub mark: Option<EventKind> }

struct Camera { eye: f64, tilt: f64, tilt_normal: Vec3, step: f64, fov: f64, dip: f64, stride: f64, bob: f64 }

/// Turns the view with a curved wall. The wall bends in steps, one per flat panel, so each step is spread over the time the
/// last panel took, and a bit more in case the next joint comes late. The same as `src/follow.js`.
struct WallFollow { left: f64, time: f64, since: f64, held: f64 }

impl WallFollow {
    const LONGEST: f64 = 0.2; // s to spread one step over, at most
    const SPARE: f64 = 1.3;   // how much longer than the last panel to take
    const EASE: f64 = 20.0;   // 1/s, rounds off what's left

    fn new() -> Self { Self { left: 0.0, time: 0.0, since: Self::LONGEST, held: 0.0 } }

    fn bend(&mut self, turn: f64) {
        if turn == 0.0 { return; }
        self.left += turn;
        self.time = self.since.min(Self::LONGEST) * Self::SPARE;
        self.since = 0.0;
    }

    fn step(&mut self, dt: f64) -> f64 {
        self.since += dt;
        let out = if self.time > dt { self.left * dt / self.time } else { self.left };
        self.left -= out;
        self.time -= dt;
        self.held += out;
        let turn = self.held * (1.0 - (-Self::EASE * dt).exp());
        self.held -= turn;
        turn
    }
}

enum Course { Waiting, Running(i64), Done(f64) }

pub struct Sim {
    pub params: Params,
    pub world: BrushWorld,
    pub player: Player,
    pub station: usize,
    pub peak: f64,
    pub history: VecDeque<Sample>,
    pub feed: VecDeque<(String, i64)>, // text and the tick it appeared
    pub show_trail: bool,
    trail: VecDeque<(Vec3, f64)>,
    previous: Vec3,
    leftover: f64,
    camera: Camera,
    follow: WallFollow,
    course: Course,
    best: Option<f64>,
}

impl Sim {
    pub fn new() -> Self {
        Self {
            params: Params::default(), world: practice::world(), player: Player::new(STATIONS[0].pos), station: 0,
            peak: 0.0, history: VecDeque::new(), feed: VecDeque::new(), show_trail: true, trail: VecDeque::new(),
            previous: STATIONS[0].pos, leftover: 0.0,
            camera: Camera { eye: 60.0, tilt: 0.0, tilt_normal: [1.0, 0.0, 0.0], step: 0.0, fov: 1.0, dip: 0.0, stride: 0.0, bob: 0.0 },
            follow: WallFollow::new(), course: Course::Waiting, best: None,
        }
    }

    /// Start a station over.
    pub fn respawn(&mut self, station: usize) {
        self.station = station;
        self.player = Player::new(STATIONS[station].pos);
        self.previous = self.player.pos;
        self.trail.clear();
        self.history.clear();
        self.feed.clear();
        self.peak = 0.0;
        self.leftover = 0.0;
        self.course = Course::Waiting;
        self.follow = WallFollow::new();
        self.camera = Camera { stride: 0.0, bob: 0.0, eye: 60.0, tilt: 0.0, step: 0.0, fov: 1.0, dip: 0.0, ..self.camera };
    }

    /// Run as many fixed ticks as `dt` seconds of real time calls for. `turn` collects how far the view should turn. Returns true if the player fell out of the world.
    pub fn advance(&mut self, dt: f64, turn: &mut f64, mut input: impl FnMut(&Player) -> Input) -> bool {
        self.leftover += dt * self.params.time_scale;
        while self.leftover >= TICK {
            self.leftover -= TICK;
            let i = input(&self.player);
            self.tick(&i);
            self.follow.bend(self.player.wall_turn * self.params.wall_follow); // the view follows curved walls
            if self.player.pos[1] < practice::KILL_Y { return true; }
        }
        *turn += self.follow.step(dt);
        false
    }

    fn tick(&mut self, input: &Input) {
        self.previous = self.player.pos;
        self.player.step(input, &self.params, &self.world);
        self.camera.step -= self.player.step_offset;
        let mut mark = None;
        for e in &self.player.events {
            if let EventKind::Land { fall_speed } = e.kind { self.camera.dip = (fall_speed / 90.0).min(10.0); }
            if let Some(text) = describe(e.kind, e.speed, &self.params) {
                self.feed.push_front((text, e.tick));
                mark = Some(e.kind);
            }
        }
        self.feed.truncate(6);
        let speed = self.player.speed();
        self.peak = self.peak.max(speed);
        push(&mut self.history, Sample { speed, mark }, HISTORY);
        let [x, y, z] = self.player.pos;
        push(&mut self.trail, ([x, y + 2.0, z], speed), TRAIL);
        self.time_course();
    }

    fn time_course(&mut self) {
        let z = self.player.pos[2];
        if self.station != 6 { return; }
        match self.course {
            Course::Waiting if z < practice::COURSE_START_Z => self.course = Course::Running(self.player.tick),
            Course::Running(start) if z < practice::COURSE_FINISH_Z && self.player.grounded => {
                let t = (self.player.tick - start) as f64 * TICK;
                self.best = Some(self.best.map_or(t, |b| b.min(t)));
                self.course = Course::Done(t);
            }
            _ => {}
        }
    }

    pub fn timer(&self) -> Option<String> {
        let best = self.best.map(|b| format!("  best {b:.2}")).unwrap_or_default();
        match self.course {
            Course::Waiting => None,
            Course::Running(start) => Some(format!("{:.2} s{best}", (self.player.tick - start) as f64 * TICK)),
            Course::Done(t) => Some(format!("Finished in {t:.2} s{best}. R to retry")),
        }
    }

    /// Ease the camera and return where to draw from.
    pub fn view(&mut self, dt: f64, yaw: f64, pitch: f64, playing: bool) -> View {
        let (p, s, c) = (&self.params, &self.player, &mut self.camera);
        let blend = self.leftover / TICK;
        let pos: Vec3 = std::array::from_fn(|i| self.previous[i] + (s.pos[i] - self.previous[i]) * blend);
        let ease = |rate: f64| 1.0 - (-rate * dt).exp();
        c.eye += (s.eye_height() - c.eye) * ease(16.0);
        c.step *= 1.0 - ease(14.0);
        c.dip *= 1.0 - ease(9.0);
        let pace = if playing && s.grounded && !s.sliding { s.speed() } else { 0.0 };
        let wall_pace = if playing && s.state() == State::WallRun { s.speed() } else { 0.0 };
        c.stride += (pace + wall_pace) * dt * p.time_scale / 95.0;
        c.bob += ((pace / 260.0).min(1.0) * p.view_bob - c.bob) * ease(8.0);
        c.fov += (if s.sliding { p.slide_fov } else { 1.0 } - c.fov) * ease(10.0);

        // Lean away from a wall, starting just before contact.
        let mut lean = 0.0;
        if s.state() == State::WallRun {
            lean = 1.0;
            c.tilt_normal = s.wall_normal().unwrap_or(c.tilt_normal);
        } else if let Some(w) = s.predict_wall(p, &self.world, 0.25, false) {
            lean = w.closeness;
            c.tilt_normal = w.normal;
        }
        c.tilt += (lean * p.wall_tilt.to_radians() - c.tilt) * ease(8.0);
        // Only the sideways part of the lean, so facing the wall doesn't pitch the view.
        let r = right_vec(yaw);
        let roll = (c.tilt * (r[0] * c.tilt_normal[0] + r[2] * c.tilt_normal[2])).tan();
        let bob = (c.stride * std::f64::consts::PI).cos().abs() * 1.6 * c.bob;
        View {
            eye: [pos[0], pos[1] + c.eye + c.step - c.dip - bob, pos[2]],
            forward: forward_vec(yaw, pitch),
            up: [r[0] * roll, 1.0, r[2] * roll],
            fov: p.fov * c.fov,
        }
    }

    /// Trail and rope, as the renderer wants them.
    pub fn lines(&self, view: View, yaw: f64) -> Vec<f32> {
        let mut out = Vec::new();
        let mut vertex = |p: Vec3, c: [f64; 3]| out.extend(p.iter().chain(&c).map(|v| *v as f32));
        if self.show_trail {
            let heat = |speed: f64| { let t = (speed / 900.0).min(1.0); [0.15 + 0.8 * t, 0.35 + 0.15 * t - 0.2 * t * t, 0.75 - 0.65 * t] };
            let n = self.trail.len().saturating_sub(6);
            for ((a, sa), (b, sb)) in self.trail.iter().zip(self.trail.iter().skip(1)).take(n) {
                vertex(*a, heat(*sa));
                vertex(*b, heat(*sb));
            }
        }
        if let Some((hook, k)) = self.player.grapple_point() {
            let r = right_vec(yaw);
            let from: Vec3 = std::array::from_fn(|i| view.eye[i] - r[i] * 14.0 - view.up[i] * 16.0);
            vertex(from, [0.1, 0.1, 0.12]);
            vertex(std::array::from_fn(|i| from[i] + (hook[i] - from[i]) * k), [0.1, 0.1, 0.12]);
        }
        out
    }
}

fn push<T>(list: &mut VecDeque<T>, item: T, max: usize) {
    list.push_back(item);
    if list.len() > max { list.pop_front(); }
}

fn describe(kind: EventKind, speed: f64, p: &Params) -> Option<String> {
    use EventKind::*;
    Some(match kind {
        Slide { boost } if boost > 0.5 => format!("Slide boost +{boost:.0}"),
        Slide { .. } => "Slide, no boost".into(),
        WallKick { ticks, gain } => format!("Wall kick, {ticks} tick{}: {gain:+.0}", if ticks == 1 { "" } else { "s" }),
        WallJump { ticks, gain } => format!("Wall jump after {:.2} s: {gain:+.0}", ticks as f64 * TICK),
        WallBounce { height, rise } => format!("Wall bounce at {height:.0}: rises {rise:.0}"),
        MiniBounce { kick: true, .. } => "Crouch kick".into(),
        MiniBounce { height, .. } => format!("Mini-bounce at {height:.0}. Green zone starts at {}", p.bounce_low),
        WallPush { height } => format!("Wall push at {height:.0}. Green zone ends at {}", p.bounce_high),
        Superglide { .. } => format!("Superglide! {speed:.0} hu/s"),
        MantleBoost => format!("Mantle boost, {speed:.0} hu/s"),
        SuperglideMiss { reason } => format!("No superglide: {reason}"),
        SuperglideLate { ticks } => format!("No superglide: crouch {ticks} ticks after jump"),
        Lurch { turn } => format!("Lurch {turn:.0}°"),
        GrappleRelease => format!("Grapple release at {speed:.0}"),
        GrappleMiss => "Grapple out of range".into(),
        ClimbStart => "Climb".into(),
        Hop => "Hop".into(),
        SlideJump => "Slide jump".into(),
        DoubleJump => "Double jump".into(),
        Mantle => "Mantle".into(),
        Jump | Land { .. } | WallStart | WallEnd { .. } | ClimbEnd { .. } | GrappleStart | GrappleEnd { .. } => return None,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn runs_at_sixty_ticks_a_second_whatever_the_frame_rate() {
        for fps in [30.0, 60.0, 144.0, 500.0] {
            let mut sim = Sim::new();
            for _ in 0..(2.0 * fps) as i32 { sim.advance(1.0 / fps, &mut 0.0, |_| Input { forward: 1.0, ..Default::default() }); }
            assert!((sim.player.tick - 120).abs() <= 1, "{fps} fps gave {} ticks", sim.player.tick);
            assert!((sim.player.speed() - 260.0).abs() < 1.0);
        }
    }

    #[test]
    fn view_turns_evenly_and_all_the_way_round_a_bend() {
        let mut follow = WallFollow::new();
        let (mut total, mut slowest, mut fastest) = (0.0, f64::MAX, 0.0_f64);
        for i in 0..240 {
            if i < 180 && i % 11 == 0 { follow.bend(5.0); }
            let turn = follow.step(TICK);
            total += turn;
            if (60..180).contains(&i) { (slowest, fastest) = (slowest.min(turn), fastest.max(turn)); }
        }
        assert!((total - 85.0).abs() < 0.1, "turned {total}");
        assert!(fastest < slowest * 1.5, "{slowest} to {fastest} a tick");
    }

    #[test]
    fn camera_stays_sane_at_every_station() {
        let mut sim = Sim::new();
        for station in 0..STATIONS.len() {
            sim.respawn(station);
            for i in 0..300 {
                sim.advance(TICK, &mut 0.0, |_| Input { forward: 1.0, crouch: i > 60, jump_pressed: i % 40 == 0, ..Default::default() });
                let v = sim.view(TICK, 0.0, 0.0, true);
                assert!(v.eye.iter().chain(&v.up).all(|x| x.is_finite()) && v.fov > 60.0 && v.fov < 140.0);
                assert_eq!(sim.lines(v, 0.0).len() % 12, 0);
            }
        }
    }
}
