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
}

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
}

/// Your game's collision. This one method is all the movement needs from an engine.
pub trait World {
    /// Sweep `hull` from `from` to `to` and report the first thing it hits. `from == to` asks "is this spot free?".
    fn trace(&self, from: Vec3, to: Vec3, hull: &Hull) -> Trace;
}
