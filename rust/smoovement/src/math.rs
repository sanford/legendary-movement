//! The little vector maths the movement needs. Mirrors `src/world.js` so both versions round alike.

/// `[x, y, z]`, with Y up.
pub type Vec3 = [f64; 3];

pub(crate) const ZERO: Vec3 = [0.0; 3];

pub(crate) fn dot(a: Vec3, b: Vec3) -> f64 { a[0] * b[0] + a[1] * b[1] + a[2] * b[2] }
pub(crate) fn add(a: Vec3, b: Vec3) -> Vec3 { [a[0] + b[0], a[1] + b[1], a[2] + b[2]] }
pub(crate) fn add_scaled(a: Vec3, b: Vec3, s: f64) -> Vec3 { [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s] }
pub(crate) fn sub(a: Vec3, b: Vec3) -> Vec3 { [a[0] - b[0], a[1] - b[1], a[2] - b[2]] }
pub(crate) fn scale(a: Vec3, s: f64) -> Vec3 { [a[0] * s, a[1] * s, a[2] * s] }
pub(crate) fn len(a: Vec3) -> f64 { dot(a, a).sqrt() }
pub(crate) fn len2(a: Vec3) -> f64 { (a[0] * a[0] + a[2] * a[2]).sqrt() }
pub(crate) fn flat(a: Vec3) -> Vec3 { [a[0], 0.0, a[2]] }
pub(crate) fn cross(a: Vec3, b: Vec3) -> Vec3 {
    [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
}
pub(crate) fn norm(a: Vec3) -> Vec3 {
    let l = len(a);
    if l > 1e-9 { scale(a, 1.0 / l) } else { ZERO }
}

pub(crate) fn lerp(a: f64, b: f64, t: f64) -> f64 { a + (b - a) * t }
/// Like `f64::clamp`, but never panics when a tuned range is upside down.
pub(crate) fn clamp(v: f64, lo: f64, hi: f64) -> f64 { v.max(lo).min(hi) }
pub(crate) fn remap(v: f64, a: f64, b: f64, c: f64, d: f64) -> f64 {
    if b <= a { if v < a { c } else { d } } else { lerp(c, d, clamp((v - a) / (b - a), 0.0, 1.0)) }
}
/// -1, 0 or 1. (`f64::signum(0.0)` is 1.)
pub(crate) fn sign(v: f64) -> f64 { if v > 0.0 { 1.0 } else if v < 0.0 { -1.0 } else { 0.0 } }
pub(crate) fn approach(v: f64, to: f64, by: f64) -> f64 { if v < to { to.min(v + by) } else { to.max(v - by) } }

/// The way a camera looks. Yaw 0 faces -Z and grows to the left; positive pitch looks up. Radians.
pub fn forward_vec(yaw: f64, pitch: f64) -> Vec3 {
    [-yaw.sin() * pitch.cos(), pitch.sin(), -yaw.cos() * pitch.cos()]
}
/// Level vector to the right of `yaw`.
pub fn right_vec(yaw: f64) -> Vec3 { [yaw.cos(), 0.0, -yaw.sin()] }
