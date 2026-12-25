//! Replays the recorded runs through Rapier's collision inside a Bevy app.
use bevy::prelude::*;
use bevy_rapier3d::prelude::*;
use serde_json::Value;
use legendary_movement_bevy::{from_bevy, legendary_movement::{Input, Params, METRES_PER_UNIT}, tick, to_bevy, LegendaryMovement, LegendaryMovementPlugin};

/// Runs that part ways with the recording at the limit of the engine's precision, and why.
const KNOWN: &[(&str, &str)] = &[
    ("random 33, station 1", "slides off the edge of a thin post and clears it one tick apart"),
];

fn num(v: &Value) -> f64 { v.as_f64().unwrap() }
fn vec3(v: &Value) -> [f64; 3] { std::array::from_fn(|i| num(&v[i])) }

fn collider(b: &Value) -> (Collider, Transform) {
    let n = |i: usize| num(&b[i]);
    if b[0] == "box" {
        let half = to_bevy([n(4) / 2.0, n(5) / 2.0, n(6) / 2.0]);
        let place = Transform::from_translation(to_bevy([n(1), n(2) + n(5) / 2.0, n(3)])).with_rotation(Quat::from_rotation_y(n(7) as f32));
        return (Collider::cuboid(half.x, half.y, half.z), place);
    }
    let third = if b[0] == "ramp" { [n(2), n(3)] } else { [n(2) + n(6), n(4)] }; // or a hood
    let points: Vec<Vec3> = [n(1) - n(5) / 2.0, n(1) + n(5) / 2.0].iter()
        .flat_map(|&x| [[x, third[0], third[1]], [x, n(2), n(4)], [x, n(2) + n(6), n(3)]]).map(to_bevy).collect();
    (Collider::convex_hull(&points).unwrap(), Transform::IDENTITY)
}

#[test]
fn matches_the_recorded_runs() {
    let text = std::fs::read_to_string(concat!(env!("CARGO_MANIFEST_DIR"), "/../../conformance/runs.json")).unwrap();
    let data: Value = serde_json::from_str(&text).unwrap();
    let (mut matched, mut failures, mut ticks, mut spent) = (0, 0, 0u32, std::time::Duration::ZERO);
    let runs = data["runs"].as_array().unwrap();
    for r in runs {
        let mut app = App::new();
        app.add_plugins((MinimalPlugins, TransformPlugin, RapierPhysicsPlugin::<NoUserData>::default()));
        let brushes = if r["world"].is_string() { &data["practice"] } else { &r["world"] };
        for b in brushes.as_array().unwrap() { app.world_mut().spawn(collider(b)); }
        let mut body = LegendaryMovement::new(Params::preset(r["preset"].as_str().unwrap()).unwrap());
        body.player.vel = vec3(&r["vel"]);
        let h = METRES_PER_UNIT as f32;
        let player = app.world_mut().spawn((body, Transform::from_translation(to_bevy(vec3(&r["pos"]))), Collider::cuboid(16.0 * h, 72.0 * h, 16.0 * h))).id();
        app.finish();
        app.cleanup();
        app.update();
        app.update();

        let (mut seen, mut at, mut worst, mut first_off) = (Vec::new(), 0u64, 0.0f64, None);
        let mut states = r["states"].as_array().unwrap().iter().peekable();
        for row in r["inputs"].as_array().unwrap() {
            let keys = row[5].as_str().unwrap();
            for _ in 0..row[0].as_u64().unwrap() {
                app.world_mut().get_mut::<LegendaryMovement>(player).unwrap().input = Input {
                    forward: num(&row[1]), side: num(&row[2]), yaw: num(&row[3]), pitch: num(&row[4]),
                    crouch: keys.contains('c'), sprint: keys.contains('s'), jump_pressed: keys.contains('j'),
                    grapple_pressed: keys.contains('g'), lurch: keys.contains('l'),
                };
                let began = std::time::Instant::now();
                app.world_mut().run_system_cached(tick).unwrap();
                spent += began.elapsed();
                ticks += 1;
                at += 1;
                seen.extend(app.world().get::<LegendaryMovement>(player).unwrap().player.events.iter().map(|e| e.kind.name().to_string()));
                if let Some(s) = states.next_if(|s| s[0].as_u64() == Some(at)) {
                    let p = from_bevy(app.world().get::<Transform>(player).unwrap().translation);
                    let off = (0..3).map(|i| (p[i] - num(&s[i + 1])).powi(2)).sum::<f64>().sqrt();
                    worst = worst.max(off);
                    if off > 1.0 { first_off.get_or_insert(at); }
                }
            }
        }
        let want: Vec<String> = r["events"].as_array().unwrap().iter().map(|e| e[1].as_str().unwrap().into()).collect();
        let name = r["name"].as_str().unwrap();
        if seen == want && worst < 1.0 { matched += 1; println!("ok     {name}: worst {worst:.3} hu"); continue; }
        let known = KNOWN.iter().any(|k| k.0 == name);
        failures += !known as u32;
        println!("{}  {name}: worst {worst:.3} hu, first off at tick {first_off:?} of {at}, events {}", if known { "known" } else { "FAIL " }, if seen == want { "match" } else { "differ" });
    }
    println!("{matched} of {} runs match, {:.0} us per tick", runs.len(), spent.as_micros() as f64 / ticks as f64);
    assert_eq!(failures, 0);
}

#[test]
fn the_plugin_moves_a_player_sixty_times_a_second() {
    let mut app = App::new();
    app.add_plugins((MinimalPlugins, TransformPlugin, RapierPhysicsPlugin::<NoUserData>::default(), LegendaryMovementPlugin));
    app.insert_resource(bevy::time::TimeUpdateStrategy::ManualDuration(std::time::Duration::from_secs_f64(1.0 / 144.0)));
    app.world_mut().spawn((Collider::cuboid(50.0, 1.0, 50.0), Transform::from_xyz(0.0, -1.0, 0.0)));
    let mut body = LegendaryMovement::default();
    body.input.forward = 1.0;
    let player = app.world_mut().spawn((body, Transform::from_xyz(0.0, 0.01, 0.0))).id();
    app.finish();
    app.cleanup();
    for _ in 0..288 { app.update(); } // two seconds at 144 frames a second
    let body = app.world().get::<LegendaryMovement>(player).unwrap();
    let at = app.world().get::<Transform>(player).unwrap().translation;
    assert_eq!(body.player.state().name(), "ground");
    assert!((body.player.speed() - body.params.get("sprintSpeed").unwrap()).abs() < 1.0, "{}", body.player.speed());
    assert!(at.z < -10.0 && at.y.abs() < 0.01, "{at}");
}
