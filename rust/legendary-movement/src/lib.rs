#![doc = include_str!("../README.md")]
#![forbid(unsafe_code)]
#![warn(missing_docs)]

mod brush;
mod math;
mod movement;
mod params;
pub mod practice;
mod spec;

pub use brush::{Brush, BrushWorld, Face, Kind};
pub use math::{forward_vec, right_vec, Vec3};
pub use movement::{ClimbZone, Event, EventKind, Input, Player, State, WallAhead};
pub use params::{Params, PRESETS, SPECS};
pub use spec::{Source, Spec};

/// Length of one simulation tick in seconds. Call [`Player::step`] exactly 60 times per simulated second.
pub const TICK: f64 = 1.0 / 60.0;
/// Multiply hammer units by this for metres (Unity, Godot, Bevy).
pub const METRES_PER_UNIT: f64 = 0.0254;
/// Multiply hu/s by this for km/h.
pub const KMH_PER_UNIT: f64 = 0.09144;

/// An axis-aligned box around a position: offsets to its lowest and highest corners.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Hull {
    /// Offset to the lowest corner.
    pub min: Vec3,
    /// Offset to the highest corner.
    pub max: Vec3,
}

impl Hull {
    /// A plain ray.
    pub const POINT: Hull = Hull { min: [0.0; 3], max: [0.0; 3] };
    /// The standing player: 32 x 72 x 32, measured from the feet.
    pub const STANDING: Hull = Hull { min: [-16.0, 0.0, -16.0], max: [16.0, 72.0, 16.0] };
    /// The crouched player: 32 x 47 x 32, measured from the feet.
    pub const CROUCHED: Hull = Hull { min: [-16.0, 0.0, -16.0], max: [16.0, 47.0, 16.0] };

    /// Which way a sharp edge or corner at `point` pushes back. Engines often report a diagonal normal there, which
    /// makes players trip on stairs and ledges. This gives the side of the box that reached the point last.
    pub fn edge_normal(&self, from: Vec3, to: Vec3, point: Vec3) -> Vec3 {
        let (mut normal, mut latest) = ([0.0; 3], f64::NEG_INFINITY);
        for i in 0..3 {
            let motion = to[i] - from[i];
            if motion == 0.0 { continue; }
            let side = if motion > 0.0 { self.max[i] } else { self.min[i] };
            let reached = (point[i] - from[i] - side) / motion;
            if reached > latest {
                latest = reached;
                normal = [0.0; 3];
                normal[i] = -motion.signum();
            }
        }
        normal
    }

    /// The same box, smaller by `by` on every side. Sweep `hull.shrunk(GAP)` when your engine gives odd answers for
    /// things that are already touching, then use [`Trace::from_contact`] with the full hull.
    pub fn shrunk(&self, by: f64) -> Hull {
        Hull { min: self.min.map(|v| v + by), max: self.max.map(|v| v - by) }
    }
}

/// How far short of a surface a sweep should stop: 1/32 hu.
pub const GAP: f64 = 1.0 / 32.0;
/// Moving into a surface by less than this is rounding, not a hit. Without it, angled walls stop players dead.
pub(crate) const PARALLEL: f64 = 1e-5;

/// The result of sweeping a [`Hull`] through the world.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Trace {
    /// How far the sweep got, from 0 to 1. Exactly 1 means nothing was hit.
    pub fraction: f64,
    /// Unit normal of the surface that was hit, pointing out of it. `None` if nothing was hit, or if the
    /// hull was stuck inside something the whole way.
    pub normal: Option<Vec3>,
    /// The hull was already inside something at the start. Only touching a surface does not count.
    pub start_solid: bool,
    /// Where the hull ended up. Stop slightly short of the surface (1/32 hu works well).
    pub end: Vec3,
}

impl Trace {
    /// A sweep that reached `to` without hitting anything.
    pub fn miss(to: Vec3) -> Self {
        Self { fraction: 1.0, normal: None, start_solid: false, end: to }
    }

    /// Work out exactly where a sweep stops, given the surface it met: any `point` on it, and its unit `normal`.
    ///
    /// Physics engines are often vague about *how far* a sweep got but good at saying *what* it hit. This uses only
    /// the second part. It may still return a miss, if the hull never comes within [`GAP`] of that surface.
    pub fn from_contact(from: Vec3, to: Vec3, hull: &Hull, point: Vec3, normal: Vec3) -> Self {
        let near: Vec3 = std::array::from_fn(|i| if normal[i] > 0.0 { hull.min[i] } else { hull.max[i] });
        let surface = math::dot(normal, point) - math::dot(normal, near);
        let (d1, d2) = (math::dot(normal, from) - surface, math::dot(normal, to) - surface);
        if d2 >= GAP || d2 >= d1 || (d2 >= 0.0 && d2 >= d1 - PARALLEL) { return Self::miss(to); }
        let fraction = ((d1 - GAP) / (d1 - d2)).max(0.0);
        Self { fraction, normal: Some(normal), start_solid: false, end: math::add_scaled(from, math::sub(to, from), fraction) }
    }

    /// Of several surfaces, given as `(point, normal)`, stop at whichever comes first. If two block equally, the one
    /// most squarely in the way wins, which keeps runs along bent walls smooth.
    pub fn from_contacts(from: Vec3, to: Vec3, hull: &Hull, contacts: impl IntoIterator<Item = (Vec3, Vec3)>) -> Self {
        let mut best = Self::miss(to);
        for (point, normal) in contacts { best.add_contact(from, to, hull, point, normal); }
        best
    }

    /// Take one more surface into account, for engines that report them one at a time. Start from [`Trace::miss`].
    pub fn add_contact(&mut self, from: Vec3, to: Vec3, hull: &Hull, point: Vec3, normal: Vec3) {
        let t = Self::from_contact(from, to, hull, point, normal);
        if t.normal.is_none() { return; }
        let motion = math::sub(to, from);
        let first = self.normal.is_none_or(|n| {
            t.fraction < self.fraction - 1e-9 || (t.fraction <= self.fraction + 1e-9 && math::dot(normal, motion) < math::dot(n, motion))
        });
        if first { *self = t; }
    }

    /// [`Trace::add_contact`] for what engines really report: slightly tilted normals, and at an edge, a direction that
    /// lies between the two faces. `face` says whether the surface at `point` truly faces `normal`; a short ray tells you.
    pub fn add_rough_contact(&mut self, from: Vec3, to: Vec3, hull: &Hull, point: Vec3, normal: Vec3, face: bool) {
        let length = math::dot(normal, normal).sqrt();
        if !(length > 1e-9 && length.is_finite()) { return; }
        let mut n = normal.map(|v| v / length);
        let motion = math::sub(to, from);
        let far = math::dot(motion, motion).sqrt();
        // An edge beside the player, such as a wall corner while checking for floor, isn't in the way: keep its normal.
        if n.iter().any(|v| v.abs() > 0.99999) { n = n.map(f64::round); }
        else if !face && math::dot(n, motion) < -0.001 * far { n = hull.edge_normal(from, to, point); }
        let t = Self::from_contact(from, to, hull, point, n);
        // In a corner both walls stop the player at once, and rounding must not decide which one counts.
        match self.normal {
            Some(old) if t.normal.is_some() && (t.fraction - self.fraction).abs() * far < 1e-3 => {
                let (fraction, end) = if t.fraction < self.fraction { (t.fraction, t.end) } else { (self.fraction, self.end) };
                let normal = if math::dot(n, motion) < math::dot(old, motion) { n } else { old };
                *self = Self { fraction, end, normal: Some(normal), ..*self };
            }
            _ => self.add_contact(from, to, hull, point, n),
        }
    }
}

/// Your game's collision. This one method is all the movement needs from an engine.
pub trait World {
    /// Sweep `hull` from `from` to `to` and report the first thing it hits. `from == to` asks "is this spot free?".
    fn trace(&self, from: Vec3, to: Vec3, hull: &Hull) -> Trace;
}
