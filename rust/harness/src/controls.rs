//! Turns keyboard, mouse and gamepad into the per-tick input the movement expects.
use eframe::egui::{Event, Key, PointerButton};
use gilrs::{Axis, Button, Gamepad, Gilrs};
use legendary_movement::{Input, Params};
use std::collections::HashSet;

const MAX_PITCH: f64 = 89.0 * std::f64::consts::PI / 180.0;

#[derive(Clone, Copy, PartialEq, Eq, Hash)]
pub enum Action { Forward, Back, Left, Right, Sprint, Jump, Crouch, Grapple }

fn action(key: Key) -> Option<Action> {
    Some(match key {
        Key::W | Key::ArrowUp => Action::Forward,
        Key::S | Key::ArrowDown => Action::Back,
        Key::A | Key::ArrowLeft => Action::Left,
        Key::D | Key::ArrowRight => Action::Right,
        Key::ShiftLeft | Key::ShiftRight => Action::Sprint,
        Key::Space => Action::Jump,
        Key::C | Key::ControlLeft => Action::Crouch,
        Key::E | Key::Q => Action::Grapple,
        _ => return None,
    })
}

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Layout { Default, BumperJumper, Bumpers }

impl Layout {
    pub const ALL: [Layout; 3] = [Layout::Default, Layout::BumperJumper, Layout::Bumpers];
    pub fn name(self) -> &'static str {
        match self {
            Layout::Default => "Default",
            Layout::BumperJumper => "Bumper Jumper",
            Layout::Bumpers => "Bumpers (jump LB, crouch RB)",
        }
    }
    /// Jump, crouch, grapple.
    fn buttons(self) -> [Button; 3] {
        match self {
            Layout::Default => [Button::South, Button::East, Button::LeftTrigger],
            Layout::BumperJumper => [Button::LeftTrigger, Button::East, Button::South],
            Layout::Bumpers => [Button::LeftTrigger, Button::RightTrigger, Button::South],
        }
    }
}

/// What a press on this frame asks the app to do.
#[derive(Clone, Copy, PartialEq, Eq)]
pub enum Command { TogglePlay, Pause, Respawn, Trail, Station(usize) }

pub struct Controls {
    pub yaw: f64,
    pub pitch: f64,
    pub layout: Layout,
    pub pad_name: Option<String>,
    pad: Option<Gilrs>,
    held: HashSet<Key>,
    tapped: HashSet<Action>, // presses shorter than a tick are kept here so none get lost
    wheel_tap: bool,
    wheel_last: bool,
    pad_crouch: bool,
    pad_sprint: bool,
    pad_move: [f64; 2],
    turn_time: f64,
}

impl Controls {
    pub fn new() -> Self {
        Self {
            yaw: 0.0, pitch: 0.0, layout: Layout::Default, pad_name: None, pad: Gilrs::new().ok(),
            held: HashSet::new(), tapped: HashSet::new(), wheel_tap: false, wheel_last: false,
            pad_crouch: false, pad_sprint: false, pad_move: [0.0; 2], turn_time: 0.0,
        }
    }

    /// Forget everything pressed (used on pause and respawn).
    pub fn reset(&mut self) {
        self.held.clear();
        self.tapped.clear();
        (self.wheel_tap, self.wheel_last, self.pad_crouch, self.pad_sprint) = (false, false, false, false);
        (self.pad_move, self.turn_time) = ([0.0; 2], 0.0);
    }

    fn look(&mut self, yaw: f64, pitch: f64) {
        self.yaw += yaw;
        self.pitch = (self.pitch + pitch).clamp(-MAX_PITCH, MAX_PITCH);
    }

    /// Feed one egui event. Only called while playing.
    pub fn event(&mut self, event: &Event, p: &Params) -> Option<Command> {
        match event {
            Event::Key { key, physical_key, pressed, repeat, .. } => {
                let key = physical_key.unwrap_or(*key); // WASD by position, whatever the keyboard layout
                if !pressed { self.held.remove(&key); return None; }
                if *repeat { return None; }
                if let Some(a) = action(key) { self.held.insert(key); self.tapped.insert(a); return None; }
                match key {
                    Key::Escape => Some(Command::Pause),
                    Key::R => Some(Command::Respawn),
                    Key::T => Some(Command::Trail),
                    _ => [Key::Num1, Key::Num2, Key::Num3, Key::Num4, Key::Num5, Key::Num6, Key::Num7, Key::Num8]
                        .iter().position(|k| *k == key).map(Command::Station),
                }
            }
            Event::MouseMoved(d) => {
                let k = p.mouse_sens * 0.022f64.to_radians();
                self.look(-d.x as f64 * k, -d.y as f64 * k);
                None
            }
            Event::PointerButton { button, pressed: true, .. } if *button != PointerButton::Primary => {
                self.tapped.insert(Action::Grapple);
                None
            }
            // Wheel up taps forward: the usual binding for tap-strafing.
            Event::MouseWheel { delta, .. } if delta.y > 0.0 => { self.wheel_tap = true; None }
            _ => None,
        }
    }

    pub fn down(&self, a: Action) -> bool { self.held.iter().any(|k| action(*k) == Some(a)) }

    /// Once per drawn frame. Returns a command if Start was pressed.
    pub fn poll_pad(&mut self, p: &Params, dt: f64, playing: bool) -> Option<Command> {
        let mut pad = self.pad.take()?;
        let mut hits = Vec::new();
        while let Some(e) = pad.next_event() {
            if let gilrs::EventType::ButtonPressed(b, _) = e.event { hits.push(b); }
        }
        let first = pad.gamepads().next().map(|(_, g)| g);
        self.pad_name = first.as_ref().map(|g| g.name().to_owned());
        let start = hits.contains(&Button::Start).then_some(Command::TogglePlay);
        match first {
            Some(g) if playing => self.read_pad(&g, &hits, p, dt),
            _ => self.pad_move = [0.0; 2],
        }
        self.pad = Some(pad);
        start
    }

    fn read_pad(&mut self, g: &Gamepad, hits: &[Button], p: &Params, dt: f64) {
        // Radial deadzone, rescaled so motion starts from zero. gilrs has up as positive.
        let stick = |x: Axis, y: Axis| {
            let (x, y) = (g.value(x) as f64, g.value(y) as f64);
            let m = x.hypot(y);
            let k = ((m - p.pad_deadzone) / (0.95 - p.pad_deadzone)).clamp(0.0, 1.0);
            if m > 0.0 { (x / m * k, y / m * k, k) } else { (0.0, 0.0, 0.0) }
        };
        let (mx, my, mm) = stick(Axis::LeftStickX, Axis::LeftStickY);
        self.pad_move = [mx, my];
        let [jump, crouch, grapple] = self.layout.buttons();
        if hits.contains(&jump) { self.tapped.insert(Action::Jump); }
        if hits.contains(&grapple) { self.tapped.insert(Action::Grapple); }
        if hits.contains(&crouch) { self.pad_crouch = !self.pad_crouch; } // toggle, as in the game's default
        if hits.contains(&Button::LeftThumb) { self.pad_sprint = true; }
        if mm < 0.3 { self.pad_sprint = false; }

        let (lx, ly, lm) = stick(Axis::RightStickX, Axis::RightStickY);
        let curve = if lm > 0.0 { lm.powf(p.pad_curve) / lm } else { 0.0 };
        self.turn_time = if lx.abs() > 0.95 { p.pad_turn_time.min(self.turn_time + dt) } else { 0.0 };
        let f = self.turn_time / p.pad_turn_time;
        let ramp = if f < 0.3 { f * 0.5 } else if f < 0.6 { 0.15 + (f - 0.3) / 0.3 * 0.25 } else { 0.4 + (f - 0.6) / 0.4 * 0.6 };
        let boost = if lx == 0.0 { 0.0 } else { lx.signum() * ramp * p.pad_turn_boost };
        let flip = if p.pad_invert != 0.0 { -1.0 } else { 1.0 };
        let rad = dt.to_radians();
        self.look(-(lx * curve * p.pad_yaw + boost) * rad, ly * curve * p.pad_pitch * rad * flip);
    }

    /// Once per simulation tick.
    pub fn sample(&mut self) -> Input {
        let on = |a| (self.down(a) || self.tapped.contains(&a)) as i32 as f64;
        let wheel = self.wheel_tap && !self.wheel_last; // alternate so fast scrolling gives distinct taps
        let moves = [Action::Forward, Action::Back, Action::Left, Action::Right];
        let mut i = Input {
            yaw: self.yaw, pitch: self.pitch,
            forward: (on(Action::Forward) + wheel as i32 as f64).min(1.0) - on(Action::Back),
            side: on(Action::Right) - on(Action::Left),
            jump_pressed: self.tapped.contains(&Action::Jump),
            grapple_pressed: self.tapped.contains(&Action::Grapple),
            crouch: on(Action::Crouch) > 0.0 || self.pad_crouch,
            sprint: self.down(Action::Sprint) || self.pad_sprint,
            lurch: wheel || moves.iter().any(|a| self.tapped.contains(a)),
        };
        if i.forward == 0.0 && i.side == 0.0 { [i.side, i.forward] = self.pad_move; }
        self.tapped.clear();
        self.wheel_tap = false;
        self.wheel_last = wheel;
        i
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn key(key: Key, pressed: bool) -> Event { Event::Key { key, physical_key: Some(key), pressed, repeat: false, modifiers: Default::default() } }

    #[test]
    fn a_tap_shorter_than_a_tick_still_counts_once() {
        let (mut c, p) = (Controls::new(), Params::default());
        for k in [Key::Space, Key::D, Key::C] { c.event(&key(k, true), &p); c.event(&key(k, false), &p); }
        let i = c.sample();
        assert!(i.jump_pressed && i.crouch && i.lurch && i.side == 1.0);
        assert_eq!(c.sample(), Input::default());
    }

    #[test]
    fn holding_a_key_lurches_only_on_the_first_tick() {
        let (mut c, p) = (Controls::new(), Params::default());
        c.event(&key(Key::W, true), &p);
        assert!(c.sample().lurch);
        let i = c.sample();
        assert!(!i.lurch && i.forward == 1.0);
    }
}
