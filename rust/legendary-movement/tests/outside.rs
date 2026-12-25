//! Moves that come from the game around the player, which the recorded runs don't cover.
use legendary_movement::{Brush, BrushWorld, Input, Kind, Params, Player, State};

fn world() -> BrushWorld {
    BrushWorld::new(vec![Brush::block([0.0, -64.0, 0.0], [9000.0, 64.0, 9000.0], Kind::Floor), Brush::block([0.0, 0.0, -1330.0], [360.0, 90.0, 2000.0], Kind::Floor)])
}

/// Someone who has just started pulling up onto a ledge.
fn mantling(world: &BrushWorld, params: &Params) -> Player {
    let mut player = Player::new([0.0; 3]);
    for i in 0..200 {
        player.step(&Input { forward: 1.0, jump_pressed: i == 45, ..Default::default() }, params, world);
        if player.state() == State::Mantle { return player; }
    }
    panic!("never reached the ledge");
}

#[test]
fn launch_lifts_a_standing_player() {
    let (world, params, mut player) = (world(), Params::default(), Player::new([0.0; 3]));
    for _ in 0..20 { player.step(&Input::default(), &params, &world); }
    player.launch([0.0, 600.0, 0.0]);
    let mut top: f64 = 0.0;
    for _ in 0..90 { player.step(&Input::default(), &params, &world); top = top.max(player.pos[1]); }
    assert!(top > 200.0, "{top}");
}

#[test]
fn launch_and_move_to_end_a_mantle() {
    let (world, params) = (world(), Params::default());
    let mut player = mantling(&world, &params);
    player.launch([0.0, 600.0, 300.0]);
    player.step(&Input::default(), &params, &world);
    assert!(player.state() == State::Air && player.vel[1] > 500.0);

    let mut player = mantling(&world, &params);
    player.move_to([500.0, 0.0, 500.0]);
    player.step(&Input::default(), &params, &world);
    assert!(player.pos[0] > 499.0 && player.state() != State::Mantle);

    let mut player = mantling(&world, &params);
    player.move_to([player.pos[0] + 3.0, player.pos[1], player.pos[2]]);
    player.step(&Input::default(), &params, &world);
    assert!(player.state() == State::Mantle && (player.pos[0] - 3.0).abs() < 0.01, "a nudge carries the mantle along");
}
