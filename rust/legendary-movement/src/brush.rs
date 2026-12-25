//! A small built-in world of convex blocks, for tests, tools and games simple enough not to need more.
use crate::math::{add_scaled, dot, norm, sub, Vec3};
use crate::{Hull, Trace, World, GAP, PARALLEL};

/// What a brush is for. Only affects how it is drawn.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[allow(missing_docs)]
pub enum Kind { Floor, Prop, Ramp, Wall, Hook, Finish }

/// One flat side of a [`Brush`].
#[derive(Clone, Debug, PartialEq)]
pub struct Face {
    /// Unit normal, pointing out.
    pub normal: Vec3,
    /// Corners in order. Always convex.
    pub points: Vec<Vec3>,
}

/// A solid convex block.
#[derive(Clone, Debug, PartialEq)]
pub struct Brush {
    /// Sides, for drawing.
    pub faces: Vec<Face>,
    /// What it is for.
    pub kind: Kind,
    planes: Vec<(Vec3, f64)>,
    min: Vec3,
    max: Vec3,
}

impl Brush {
    /// Build from outward faces. The shape must be convex and closed.
    pub fn new(faces: Vec<Face>, kind: Kind) -> Self {
        let (mut min, mut max) = ([f64::INFINITY; 3], [f64::NEG_INFINITY; 3]);
        for p in faces.iter().flat_map(|f| &f.points) {
            for i in 0..3 {
                min[i] = min[i].min(p[i]);
                max[i] = max[i].max(p[i]);
            }
        }
        let mut planes: Vec<_> = faces.iter().map(|f| (f.normal, dot(f.normal, f.points[0]))).collect();
        // Axial bevels stop an expanded box from catching on phantom corners.
        for i in 0..3 {
            for s in [-1.0, 1.0] {
                let mut n = [0.0; 3];
                n[i] = s;
                if !planes.iter().any(|(q, _)| dot(*q, n) > 0.9999) {
                    planes.push((n, if s > 0.0 { max[i] } else { -min[i] }));
                }
            }
        }
        Self { faces, kind, planes, min, max }
    }

    /// Box of `size` (width, height, depth) standing on `base`, the centre of its underside.
    pub fn block(base: Vec3, size: Vec3, kind: Kind) -> Self { Self::turned_block(base, size, 0.0, kind) }

    /// [`Brush::block`], turned by `yaw` radians.
    pub fn turned_block(base: Vec3, size: Vec3, yaw: f64, kind: Kind) -> Self {
        let (s, c) = (yaw.sin(), yaw.cos());
        let at = |x: f64, y: f64, z: f64| [base[0] + x * c + z * s, base[1] + y, base[2] - x * s + z * c];
        let dir = |x: f64, z: f64| [x * c + z * s, 0.0, -x * s + z * c];
        let (a, h, b) = (size[0] / 2.0, size[1], size[2] / 2.0);
        let face = |normal, points: [Vec3; 4]| Face { normal, points: points.to_vec() };
        Self::new(vec![
            face([0.0, 1.0, 0.0], [at(-a, h, b), at(a, h, b), at(a, h, -b), at(-a, h, -b)]),
            face([0.0, -1.0, 0.0], [at(-a, 0.0, -b), at(a, 0.0, -b), at(a, 0.0, b), at(-a, 0.0, b)]),
            face(dir(1.0, 0.0), [at(a, 0.0, b), at(a, 0.0, -b), at(a, h, -b), at(a, h, b)]),
            face(dir(-1.0, 0.0), [at(-a, 0.0, -b), at(-a, 0.0, b), at(-a, h, b), at(-a, h, -b)]),
            face(dir(0.0, 1.0), [at(-a, 0.0, b), at(a, 0.0, b), at(a, h, b), at(-a, h, b)]),
            face(dir(0.0, -1.0), [at(a, 0.0, -b), at(-a, 0.0, -b), at(-a, h, -b), at(a, h, -b)]),
        ], kind)
    }

    /// Slope `width` wide, centred on `x`, standing on `y`. It is `height` tall at `z_high` and falls to nothing at `z_low`.
    pub fn ramp(x: f64, y: f64, z_high: f64, z_low: f64, width: f64, height: f64, kind: Kind) -> Self {
        let (l, r, run, t) = (x - width / 2.0, x + width / 2.0, z_low - z_high, y + height);
        let dir = if run < 0.0 { -1.0 } else { 1.0 };
        let face = |normal, points: &[Vec3]| Face { normal, points: points.to_vec() };
        Self::new(vec![
            face(norm([0.0, run.abs(), height * dir]), &[[l, y, z_low], [r, y, z_low], [r, t, z_high], [l, t, z_high]]),
            face([0.0, -1.0, 0.0], &[[l, y, z_high], [r, y, z_high], [r, y, z_low], [l, y, z_low]]),
            face([0.0, 0.0, -dir], &[[l, y, z_high], [r, y, z_high], [r, t, z_high], [l, t, z_high]]),
            face([1.0, 0.0, 0.0], &[[r, y, z_high], [r, y, z_low], [r, t, z_high]]),
            face([-1.0, 0.0, 0.0], &[[l, y, z_high], [l, y, z_low], [l, t, z_high]]),
        ], kind)
    }

    /// Wedge with a sloped underside, `width` wide and centred on `x`: at `y` where it meets `z_low`, rising to
    /// `y + height` at `z_high`. The top is flat. Put it over a low gap to guide players under.
    pub fn hood(x: f64, y: f64, z_high: f64, z_low: f64, width: f64, height: f64, kind: Kind) -> Self {
        let (l, r, run, t) = (x - width / 2.0, x + width / 2.0, z_low - z_high, y + height);
        let dir = if run < 0.0 { -1.0 } else { 1.0 };
        let face = |normal, points: &[Vec3]| {
            let mut points = points.to_vec();
            if run < 0.0 { points.reverse(); } // keep corners in the same order seen from outside
            Face { normal, points }
        };
        Self::new(vec![
            face(norm([0.0, -run.abs(), -height * dir]), &[[l, t, z_high], [r, t, z_high], [r, y, z_low], [l, y, z_low]]),
            face([0.0, 1.0, 0.0], &[[l, t, z_low], [r, t, z_low], [r, t, z_high], [l, t, z_high]]),
            face([0.0, 0.0, dir], &[[l, y, z_low], [r, y, z_low], [r, t, z_low], [l, t, z_low]]),
            face([1.0, 0.0, 0.0], &[[r, y, z_low], [r, t, z_high], [r, t, z_low]]),
            face([-1.0, 0.0, 0.0], &[[l, y, z_low], [l, t, z_low], [l, t, z_high]]),
        ], kind)
    }
}

/// A [`World`] made of [`Brush`]es. Checks every brush, which is fine for a few hundred.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct BrushWorld {
    /// Everything solid.
    pub brushes: Vec<Brush>,
}

impl BrushWorld {
    /// A world of these brushes.
    pub fn new(brushes: Vec<Brush>) -> Self { Self { brushes } }
}

impl World for BrushWorld {
    fn trace(&self, from: Vec3, to: Vec3, hull: &Hull) -> Trace {
        let mut out = Trace::miss(to);
        let lo: Vec3 = std::array::from_fn(|i| from[i].min(to[i]) + hull.min[i] - 1.0);
        let hi: Vec3 = std::array::from_fn(|i| from[i].max(to[i]) + hull.max[i] + 1.0);
        'brushes: for b in &self.brushes {
            if (0..3).any(|i| lo[i] > b.max[i] || hi[i] < b.min[i]) { continue; }
            let (mut enter, mut leave, mut normal) = (-1.0f64, 1.0f64, None);
            let (mut start_out, mut end_out) = (false, false);
            for &(n, d) in &b.planes {
                let near: Vec3 = std::array::from_fn(|i| if n[i] > 0.0 { hull.min[i] } else { hull.max[i] });
                let dist = d - dot(n, near);
                let (d1, d2) = (dot(n, from) - dist, dot(n, to) - dist);
                if d1 >= 0.0 { start_out = true; } // exactly touching is not inside
                if d2 > 0.0 { end_out = true; }
                if d1 >= 0.0 && (d2 >= GAP || d2 >= d1 || (d2 >= 0.0 && d2 >= d1 - PARALLEL)) { continue 'brushes; }
                if d1 < 0.0 && d2 <= 0.0 { continue; }
                if d1 > d2 {
                    let f = ((d1 - GAP) / (d1 - d2)).max(0.0);
                    if f > enter { enter = f; normal = Some(n); }
                } else {
                    leave = leave.min((d1 + GAP) / (d1 - d2));
                }
            }
            if !start_out {
                out.start_solid = true;
                if !end_out { out.fraction = 0.0; }
                continue;
            }
            if enter > -1.0 && enter < leave && enter < out.fraction {
                out.fraction = enter;
                out.normal = normal;
            }
        }
        out.end = if out.fraction == 1.0 { to } else { add_scaled(from, sub(to, from), out.fraction) };
        out
    }
}

/// Worlds can be combined: whichever is hit first wins.
impl<A: World, B: World> World for (A, B) {
    fn trace(&self, from: Vec3, to: Vec3, hull: &Hull) -> Trace {
        let (a, b) = (self.0.trace(from, to, hull), self.1.trace(from, to, hull));
        let start_solid = a.start_solid || b.start_solid;
        Trace { start_solid, ..if b.fraction < a.fraction { b } else { a } }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn combined_worlds_report_the_nearer_hit() {
        let wall = |z| BrushWorld::new(vec![Brush::block([0.0, 0.0, z], [100.0, 100.0, 10.0], Kind::Wall)]);
        let t = (wall(-200.0), wall(-100.0)).trace([0.0, 10.0, 0.0], [0.0, 10.0, -300.0], &Hull::POINT);
        assert!((t.end[2] + 95.0).abs() < 0.1);
    }

    #[test]
    fn a_contact_gives_the_same_stop_as_a_full_trace() {
        let world = BrushWorld::new(vec![Brush::block([0.0, 0.0, -100.0], [400.0, 400.0, 24.0], Kind::Wall)]);
        for to in [[0.0, 10.0, -90.0], [30.0, 5.0, -71.99], [0.0, 10.0, -71.0], [5.0, 10.0, 20.0]] {
            let (from, hull) = ([0.0, 10.0, 0.0], Hull::STANDING);
            let (a, b) = (world.trace(from, to, &hull), Trace::from_contact(from, to, &hull, [77.0, 3.0, -88.0], [0.0, 0.0, 1.0]));
            assert!((a.fraction - b.fraction).abs() < 1e-12 && a.normal == b.normal, "{a:?} vs {b:?}");
        }
    }

    #[test]
    fn an_edge_pushes_back_on_the_side_that_reached_it_last() {
        let (hull, lip) = (Hull::STANDING, [0.0, 16.0, -50.0]);
        assert_eq!(hull.edge_normal([0.0, 0.0, 0.0], [0.0, 0.0, -60.0], lip), [0.0, 0.0, 1.0]); // walking into a step
        assert_eq!(hull.edge_normal([0.0, 30.0, -40.0], [0.0, 10.0, -41.0], lip), [0.0, 1.0, 0.0]); // landing on it
    }
}
