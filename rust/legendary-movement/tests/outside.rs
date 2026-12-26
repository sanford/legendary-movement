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

#[test]
fn running_off_the_end_of_a_wall_lets_go_whichever_way_it_points() {
    let params = Params::default();
    for width in [24.0, 200.0] { for deg in (0..360).step_by(5) { for side in [-1.0, 1.0] {
        let yaw = f64::from(deg).to_radians();
        let (out, along) = ([yaw.cos() * side, -yaw.sin() * side], [-yaw.sin(), -yaw.cos()]);
        let world = BrushWorld::new(vec![
            Brush::block([0.0, -64.0, 0.0], [9000.0, 64.0, 9000.0], Kind::Floor),
            Brush::turned_block([0.0; 3], [width, 900.0, 600.0], yaw, Kind::Wall),
        ]);
        let away = width / 2.0 + 30.0;
        let mut player = Player::new([out[0] * away - along[0] * 100.0, 300.0, out[1] * away - along[1] * 100.0]);
        player.vel = [along[0] * 300.0 - out[0] * 150.0, 100.0, along[1] * 300.0 - out[1] * 150.0];
        let (mut turned, mut ran) = (0.0, false);
        for _ in 0..100 {
            player.step(&Input { forward: 1.0, yaw, ..Default::default() }, &params, &world);
            turned += player.wall_turn.abs();
            ran |= player.state() == State::WallRun;
        }
        assert!(ran && turned == 0.0 && player.state() != State::WallRun, "{width} wide at {deg} degrees, side {side}: turned {turned:.2}");
    } } }
}

#[test]
fn rough_contacts_in_a_corner() {
    use legendary_movement::{Hull, Trace, GAP};
    let hull = Hull { min: [-16.0, 0.0, -16.0], max: [16.0, 72.0, 16.0] };
    // resting against a wall at x = 16 and another at z = -16, and moving mostly along -z, so that wall should win
    let (from, to) = ([-GAP, 10.0, GAP], [1.0, 10.0, -5.0]);
    let (x, z) = (([16.0 + 1e-6, 40.0, 0.0], [-1.0, 1e-6, 0.0]), ([0.0, 40.0, -16.0 - 1e-6], [0.0, 1e-6, 1.0]));
    for order in [[x, z], [z, x]] {
        let mut t = Trace::miss(to);
        for (p, n) in order { t.add_rough_contact(from, to, &hull, p, n, true); }
        assert_eq!(t.normal, Some([0.0, 0.0, 1.0]));
        assert!(t.fraction < 1e-5);
    }
    // stepping onto a stair edge: the engine says "diagonal", but the player is blocked by its front
    let mut t = Trace::miss([0.0, 0.0, -5.0]);
    t.add_rough_contact([0.0; 3], [0.0, 0.0, -5.0], &hull, [0.0, 8.0, -18.0], [0.0, 0.7, 0.7], false);
    assert_eq!(t.normal, Some([0.0, 0.0, 1.0]));
    // nonsense from the engine is ignored
    let mut t = Trace::miss([0.0, 0.0, -5.0]);
    t.add_rough_contact([0.0; 3], [0.0, 0.0, -5.0], &hull, [0.0; 3], [0.0; 3], true);
    assert_eq!(t, Trace::miss([0.0, 0.0, -5.0]));
}
