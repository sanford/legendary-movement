//! Replays the recorded runs and checks that every one comes out the same, here as in the browser that recorded them.
use serde_json::Value;
use legendary_movement::{practice, Brush, BrushWorld, Input, Kind, Params, Player, Vec3};

fn num(v: &Value) -> f64 { v.as_f64().unwrap() }
fn vec3(v: &[Value]) -> Vec3 { [num(&v[0]), num(&v[1]), num(&v[2])] }

fn brush(v: &Value) -> Brush {
    let a = v.as_array().unwrap();
    let n = |i: usize| num(&a[i]);
    let kind = match a.last().unwrap().as_str().unwrap() {
        "floor" => Kind::Floor, "prop" => Kind::Prop, "ramp" => Kind::Ramp, "wall" => Kind::Wall, "hook" => Kind::Hook, "finish" => Kind::Finish,
        k => panic!("unknown kind {k}"),
    };
    match a[0].as_str().unwrap() {
        "box" => Brush::turned_block([n(1), n(2), n(3)], [n(4), n(5), n(6)], n(7), kind),
        "ramp" => Brush::ramp(n(1), n(2), n(3), n(4), n(5), n(6), kind),
        "hood" => Brush::hood(n(1), n(2), n(3), n(4), n(5), n(6), kind),
        s => panic!("unknown shape {s}"),
    }
}

fn brushes(v: &Value) -> Vec<Brush> { v.as_array().unwrap().iter().map(brush).collect() }

#[test]
fn matches_the_recorded_runs() {
    let text = std::fs::read_to_string(concat!(env!("CARGO_MANIFEST_DIR"), "/../../conformance/runs.json")).unwrap();
    let data: Value = serde_json::from_str(&text).unwrap();

    let practice = practice::world();
    let recorded = brushes(&data["practice"]);
    assert_eq!(practice.brushes.len(), recorded.len());
    for (i, (a, b)) in practice.brushes.iter().zip(&recorded).enumerate() {
        // sin and cos differ in the last digit between languages, so allow a hair
        let same = a.kind == b.kind && a.faces.len() == b.faces.len() && a.faces.iter().zip(&b.faces)
            .all(|(f, g)| f.points.iter().flatten().zip(g.points.iter().flatten()).all(|(p, q)| (p - q).abs() < 1e-9));
        assert!(same, "practice brush {i}: {a:?} vs {b:?}");
    }

    let (mut total, mut worst) = (0, 0.0f64);
    for run in data["runs"].as_array().unwrap() {
        let name = run["name"].as_str().unwrap();
        let params = Params::preset(run["preset"].as_str().unwrap()).unwrap();
        let own = (run["world"] != "practice").then(|| BrushWorld::new(brushes(&run["world"])));
        let world = own.as_ref().unwrap_or(&practice);
        let mut player = Player::new(vec3(run["pos"].as_array().unwrap()));
        player.vel = vec3(run["vel"].as_array().unwrap());
        let mut states = run["states"].as_array().unwrap().iter().peekable();
        let mut events = run["events"].as_array().unwrap().iter();
        for row in run["inputs"].as_array().unwrap() {
            let flags = row[5].as_str().unwrap();
            let input = Input {
                forward: num(&row[1]), side: num(&row[2]), yaw: num(&row[3]), pitch: num(&row[4]),
                jump_pressed: flags.contains('j'), crouch: flags.contains('c'), sprint: flags.contains('s'),
                grapple_pressed: flags.contains('g'), lurch: flags.contains('l'),
            };
            for _ in 0..row[0].as_i64().unwrap() {
                player.step(&input, &params, world);
                total += 1;
                for e in &player.events {
                    let want = events.next().unwrap_or_else(|| panic!("{name}: extra event {e:?}"));
                    assert!(want[0] == e.tick && want[1] == e.kind.name() && (num(&want[2]) - e.speed).abs() < 1e-3, "{name}: got {e:?}, want {want}");
                }
                if let Some(s) = states.next_if(|s| s[0] == player.tick) {
                    let s = s.as_array().unwrap();
                    let (pos, vel) = (vec3(&s[1..]), vec3(&s[4..]));
                    let off = (0..3).map(|i| (pos[i] - player.pos[i]).abs().max((vel[i] - player.vel[i]).abs())).fold(0.0, f64::max);
                    worst = worst.max(off);
                    assert!(off < 1e-3, "{name}, tick {}: off by {off}\n got {:?} {:?}\nwant {pos:?} {vel:?}", player.tick, player.pos, player.vel);
                    assert_eq!(player.state().name(), s[7].as_str().unwrap(), "{name}, tick {}", player.tick);
                }
            }
        }
        assert!(events.next().is_none() && states.next().is_none(), "{name}: run ended early");
    }
    println!("{total} ticks match; largest difference {worst:e} hu");
}
