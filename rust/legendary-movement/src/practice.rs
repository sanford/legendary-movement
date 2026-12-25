//! The practice world from the demo: eight stations covering every move.
//!
//! Handy for trying the crate before your own levels exist.
use crate::{Brush, BrushWorld, Kind, Vec3};
use std::f64::consts::PI;

/// Fall below this and you should respawn.
pub const KILL_Y: f64 = -1000.0;
/// Station 7 is timed: the clock starts when z drops below this.
pub const COURSE_START_Z: f64 = 250.0;
/// Land past this z to finish station 7.
pub const COURSE_FINISH_Z: f64 = -7000.0;

/// A place to start practising.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Station {
    /// What to practise here.
    pub name: &'static str,
    /// Where to put the player.
    pub pos: Vec3,
    /// Which way to face, in radians.
    pub yaw: f64,
}

/// The eight stations.
pub const STATIONS: [Station; 8] = [
    Station { name: "Runway: slidehop and air strafe", pos: [-1900.0, 1.0, 1000.0], yaw: 0.0 },
    Station { name: "Slope: slide for speed", pos: [-1300.0, 601.0, 800.0], yaw: 0.0 },
    Station { name: "Straight wall run", pos: [-520.0, 1.0, 900.0], yaw: 0.0 },
    Station { name: "Wall-kick corridor", pos: [202.0, 1.0, 900.0], yaw: 0.0 },
    Station { name: "Curved wall", pos: [1700.0, 1.0, 100.0], yaw: -0.5 },
    Station { name: "Grapple field", pos: [300.0, 1.0, -3100.0], yaw: 0.0 },
    Station { name: "Gauntlet (timed)", pos: [4000.0, 1.0, 850.0], yaw: 0.0 },
    Station { name: "Climb, wall bounce, mantle moves", pos: [-1800.0, 1.0, -2850.0], yaw: 0.0 },
];

/// Build the practice world.
pub fn world() -> BrushWorld {
    let mut b = Vec::new();
    // x, y, z, width, height, depth
    let mut add = |x: f64, y: f64, z: f64, w: f64, h: f64, d: f64, kind| b.push(Brush::block([x, y, z], [w, h, d], kind));
    use Kind::*;
    add(200., -64., -2600., 5200., 64., 7600., Floor);

    // 1: open runway for slidehops and strafing, with hurdles to one side
    for i in 0..5 { add(-2250., 0., -400. - i as f64 * 500., 200., 40., 24., Prop); }
    // Posts close to the running lines: nearby things rushing past are what make speed visible.
    for z in (0..).map(|i| 700. - i as f64 * 256.).take_while(|z| *z > -2500.) {
        add(-1740., 0., z, 16., 150., 16., Prop);
        add(-2060., 0., z, 16., 150., 16., Prop);
    }
    for z in (0..).map(|i| 700. - i as f64 * 128.).take_while(|z| *z > 300.) { add(-440., 0., z, 16., 150., 16., Prop); }

    // 2: slide slope, kicker, stairs
    add(-1300., 0., 700., 400., 600., 400., Floor);
    b.push(Brush::ramp(-1300., 0., 500., -1000., 400., 600., Ramp));
    b.push(Brush::ramp(-1300., 0., -2300., -1900., 400., 120., Ramp));
    let mut add = |x: f64, y: f64, z: f64, w: f64, h: f64, d: f64, kind| b.push(Brush::block([x, y, z], [w, h, d], kind));
    for i in 0..12 { add(-1560., 0., 400. - i as f64 * 32., 100., 16. * (i + 1) as f64, 32., Prop); }

    // 3: a long straight wall
    add(-600., 0., -900., 24., 420., 2400., Wall);

    // 4: parallel walls for chained kicks
    add(40., 0., -1200., 24., 800., 3200., Wall);
    add(364., 0., -1200., 24., 800., 3200., Wall);

    // 5: curved wall, run the inside
    let (r, n) = (800., 28);
    for i in 0..n {
        let a = -PI * 0.1 + (i as f64 / (n - 1) as f64) * PI * 1.2;
        let size = [24., 420., (r * PI * 1.2) / (n - 1) as f64 + 14.];
        b.push(Brush::turned_block([1500. + a.cos() * r, 0., -900. - a.sin() * r], size, a, Wall));
    }

    // 6: grapple field
    let mut add = |x: f64, y: f64, z: f64, w: f64, h: f64, d: f64, kind| b.push(Brush::block([x, y, z], [w, h, d], kind));
    for (x, z, h) in [
        (-600., -3700., 700.), (300., -4000., 900.), (1100., -3700., 700.), (-200., -4700., 800.),
        (800., -4900., 1000.), (1700., -4600., 800.), (-1100., -4800., 900.), (300., -5700., 1000.),
    ] { add(x, 0., z, 140., h, 140., Hook); }
    add(300., 640., -4400., 1400., 40., 60., Hook);
    add(300., 760., -5300., 1800., 40., 60., Hook);

    // 8: a climbable block, facing bounce wall and landing, then a row of superglide ledges
    add(-2050., 0., -3500., 400., 180., 200., Wall);
    add(-2050., 0., -4400., 400., 420., 24., Wall);
    add(-2050., 0., -4110., 400., 110., 180., Prop);
    for i in 0..6 { add(-1550., 0., -3350. - i as f64 * 560., 240., 90., 160., Ramp); }

    // 7: gauntlet at x = 4000: jump, wall run, kick chain, slope, grapple gap, finish
    let x = 4000.;
    add(x, -64., 600., 400., 64., 700., Floor);
    add(x, -64., -325., 400., 64., 450., Floor);
    add(x - 160., -100., -1050., 24., 500., 900., Wall);
    add(x, -64., -1750., 400., 64., 400., Floor);
    add(x + 150., -100., -2350., 24., 700., 700., Wall);
    add(x - 150., -100., -2850., 24., 700., 700., Wall);
    add(x + 150., -100., -3350., 24., 700., 700., Wall);
    add(x, -64., -3950., 500., 64., 500., Floor);
    b.push(Brush::ramp(x, -564., -4200., -5200., 500., 500., Ramp));
    let mut add = |x: f64, y: f64, z: f64, w: f64, h: f64, d: f64, kind| b.push(Brush::block([x, y, z], [w, h, d], kind));
    add(x, -628., -4700., 500., 64., 1000., Floor);
    add(x, -628., -5500., 500., 64., 600., Floor);
    add(x, 100., -6500., 500., 50., 80., Hook);
    add(x, -628., -7400., 600., 64., 800., Finish);
    BrushWorld::new(b)
}
