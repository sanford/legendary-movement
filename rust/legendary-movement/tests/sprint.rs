//! `sprintAnyWay` isn't in any preset, so the recorded runs don't cover it.
use legendary_movement::{Brush, BrushWorld, Input, Kind, Params, Player};

fn speed(any_way: f64, forward: f64, side: f64) -> f64 {
    let world = BrushWorld::new(vec![Brush::block([0.0, -64.0, 0.0], [9000.0, 64.0, 9000.0], Kind::Floor)]);
    let params = Params { sprint_any_way: any_way, ..Params::default() };
    let mut player = Player::new([0.0; 3]);
    for _ in 0..60 { player.step(&Input { forward, side, ..Default::default() }, &params, &world); }
    player.speed()
}

#[test]
fn sprints_backward_only_when_asked_to() {
    for (forward, side) in [(1.0, 0.0), (0.0, 1.0), (-1.0, 0.0), (-1.0, 1.0)] {
        assert!((speed(1.0, forward, side) - 260.0).abs() < 0.01);
    }
    assert!((speed(0.0, -1.0, 0.0) - 173.5).abs() < 0.01);
}
