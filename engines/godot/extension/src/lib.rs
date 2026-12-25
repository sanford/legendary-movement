//! `LegendaryMovementBody`: a CharacterBody3D that moves with Legendary Movement and collides through Godot's own physics.
use godot::classes::notify::Node3DNotification;
use godot::classes::{
    BoxShape3D, CharacterBody3D, CollisionShape3D, ICharacterBody3D, PhysicsDirectSpaceState3D, PhysicsRayQueryParameters3D,
    PhysicsShapeQueryParameters3D,
};
use godot::prelude::*;
use legendary_movement::{Hull, Input, Params, Player, Trace, Vec3, World, GAP, METRES_PER_UNIT, PRESETS};

struct LegendaryMovement;

#[gdextension]
unsafe impl ExtensionLibrary for LegendaryMovement {}

fn to_godot(v: Vec3) -> Vector3 { Vector3::new((v[0] * METRES_PER_UNIT) as f32, (v[1] * METRES_PER_UNIT) as f32, (v[2] * METRES_PER_UNIT) as f32) }
fn from_godot(v: Vector3) -> Vec3 { [v.x, v.y, v.z].map(|c| c as f64 / METRES_PER_UNIT) }
fn direction(v: Vector3) -> Vec3 {
    let v = [v.x as f64, v.y as f64, v.z as f64];
    let l = (v[0] * v[0] + v[1] * v[1] + v[2] * v[2]).sqrt();
    v.map(|c| c / l)
}

/// Godot's physics as a Legendary Movement world.
struct Space { state: Gd<PhysicsDirectSpaceState3D>, shape: Gd<BoxShape3D>, mask: u32, exclude: Array<Rid> }

impl Space {
    fn query(&self, at: Vec3, hull: &Hull) -> Gd<PhysicsShapeQueryParameters3D> {
        let size: Vec3 = std::array::from_fn(|i| hull.max[i] - hull.min[i]);
        let center: Vec3 = std::array::from_fn(|i| at[i] + (hull.max[i] + hull.min[i]) / 2.0);
        let mut shape = self.shape.clone();
        shape.set_size(to_godot(size));
        let mut q = PhysicsShapeQueryParameters3D::new_gd();
        q.set_shape(&shape);
        q.set_transform(Transform3D::new(Basis::IDENTITY, to_godot(center)));
        q.set_collision_mask(self.mask);
        q.set_exclude(&self.exclude);
        q
    }

    fn overlaps(&self, at: Vec3, hull: &Hull) -> bool {
        !self.state.clone().intersect_shape_ex(&self.query(at, hull)).max_results(1).done().is_empty()
    }

    /// Everything within a hair of the hull at `at`, as points and normals.
    fn contacts(&self, from: Vec3, to: Vec3, at: Vec3, hull: &Hull) -> Vec<(Vec3, Vec3)> {
        let (mut q, mut exclude, mut found) = (self.query(at, &hull.shrunk(-1.5 * GAP)), self.exclude.duplicate_shallow(), Vec::new());
        let moving = to_godot(std::array::from_fn(|i| to[i] - from[i])).normalized();
        for _ in 0..6 { // get_rest_info reports one object at a time
            let info = self.state.clone().get_rest_info(&q);
            let (Some(p), Some(n), Some(rid)) = (info.get("point"), info.get("normal"), info.get("rid")) else { break };
            let (p, n): (Vector3, Vector3) = (p.to(), n.to());
            // An edge beside the player, such as a wall corner while checking for floor, isn't in the way: keep its normal.
            let normal = if n.dot(moving) > -0.001 || self.is_face(p, n) { direction(n) } else { hull.edge_normal(from, to, from_godot(p)) };
            found.push((from_godot(p), normal));
            exclude.push(rid.to::<Rid>());
            q.set_exclude(&exclude);
        }
        found
    }

    /// Whether the surface at `p` really faces `n`. At an edge, Godot reports a direction between the two faces.
    fn is_face(&self, p: Vector3, n: Vector3) -> bool {
        if n.x.abs().max(n.y.abs()).max(n.z.abs()) > 0.9999 { return true; }
        let Some(mut q) = PhysicsRayQueryParameters3D::create(p + n * 0.02, p - n * 0.02) else { return true };
        q.set_collision_mask(self.mask);
        q.set_exclude(&self.exclude);
        self.state.clone().intersect_ray(&q).get("normal").is_some_and(|m| m.to::<Vector3>().dot(n) > 0.999)
    }

    fn ray(&self, from: Vec3, to: Vec3) -> Trace {
        let Some(mut q) = PhysicsRayQueryParameters3D::create(to_godot(from), to_godot(to)) else { return Trace::miss(to) };
        q.set_collision_mask(self.mask);
        q.set_exclude(&self.exclude);
        let hit = self.state.clone().intersect_ray(&q);
        match (hit.get("position"), hit.get("normal")) {
            (Some(p), Some(n)) => Trace::from_contact(from, to, &Hull::POINT, from_godot(p.to()), direction(n.to())),
            _ => Trace::miss(to),
        }
    }
}

impl World for Space {
    fn trace(&self, from: Vec3, to: Vec3, hull: &Hull) -> Trace {
        if *hull == Hull::POINT { return self.ray(from, to); }
        // Godot ignores anything a sweep already touches, so sweep a slightly smaller box that never quite touches.
        let small = hull.shrunk(GAP);
        if self.overlaps(from, &small) {
            let stuck = self.overlaps(to, &small);
            return Trace { fraction: if stuck { 0.0 } else { 1.0 }, normal: None, start_solid: true, end: if stuck { from } else { to } };
        }
        if from == to { return Trace::miss(to); }
        let mut q = self.query(from, &small);
        q.set_motion(to_godot(std::array::from_fn(|i| to[i] - from[i])));
        let blocked = self.state.clone().cast_motion(&q).get(1).unwrap_or(1.0) as f64;
        // Godot only narrows the distance down to 1/256 of the sweep. Ask what is there, and work out the rest exactly.
        let at = std::array::from_fn(|i| from[i] + (to[i] - from[i]) * blocked);
        Trace::from_contacts(from, to, hull, self.contacts(from, to, at, hull))
    }
}

/// First-person movement inspired by Titanfall and Apex Legends. Set the inputs, then call `tick()` 60 times a second.
#[derive(GodotClass)]
#[class(base = CharacterBody3D)]
struct LegendaryMovementBody {
    /// Look direction in radians. 0 faces -Z.
    #[var]
    yaw: f64,
    /// Look direction in radians. Positive looks up.
    #[var]
    pitch: f64,
    /// x is right, y is forward, each from -1 to 1.
    #[var]
    move_input: Vector2,
    /// Crouch is held.
    #[var]
    crouch: bool,
    /// Sprint is held. Not needed while autoSprint is 1.
    #[var]
    sprint: bool,
    params: Params,
    player: Player,
    placed: Vector3, // where we last put the node, to notice when something else moves it
    pressed: Input,
    shape: Gd<BoxShape3D>,
    collider: Option<Gd<CollisionShape3D>>,
    base: Base<CharacterBody3D>,
}

#[godot_api]
impl ICharacterBody3D for LegendaryMovementBody {
    fn init(base: Base<CharacterBody3D>) -> Self {
        let mut shape = BoxShape3D::new_gd();
        shape.set_margin(0.0);
        Self {
            yaw: 0.0, pitch: 0.0, move_input: Vector2::ZERO, crouch: false, sprint: false,
            params: Params::default(), player: Player::new([0.0; 3]), placed: Vector3::new(f32::NAN, 0.0, 0.0), pressed: Input::default(),
            shape, collider: None, base,
        }
    }

    // Not ready(): a script's own _ready() would replace it, and then there'd be no collider.
    fn on_notification(&mut self, what: Node3DNotification) {
        if what != Node3DNotification::READY || self.collider.is_some() { return; }
        // A box so other things can hit the player. Your own sweeps ignore it.
        let mut collider = CollisionShape3D::new_alloc();
        collider.set_shape(&BoxShape3D::new_gd());
        self.base_mut().add_child(&collider);
        self.collider = Some(collider);
        self.fit_collider();
    }
}

#[godot_api]
impl LegendaryMovementBody {
    /// Something happened, such as "slide", "wall kick" or "superglide". `speed` is in inches per second.
    #[signal]
    fn moved(event: GString, speed: f64);

    /// Jump went down. Kept until the next tick, so quick taps count.
    #[func]
    fn press_jump(&mut self) { self.pressed.jump_pressed = true; }
    /// Grapple went down. Fires, or lets go.
    #[func]
    fn press_grapple(&mut self) { self.pressed.grapple_pressed = true; }
    /// A movement key went down. Never call this for a stick.
    #[func]
    fn press_move_key(&mut self) { self.pressed.lurch = true; }

    /// Advance 1/60 s. Call it from `_physics_process` with the physics rate at 60.
    #[func]
    fn tick(&mut self) {
        let Some(world) = self.base().get_world_3d() else { return godot_error!("LegendaryMovementBody must be inside a 3D scene") };
        let Some(state) = world.clone().get_direct_space_state() else { return };
        let here = self.base().get_global_position();
        if self.placed.x.is_nan() { // new: climb heights count from here
            let vel = self.player.vel;
            self.player = Player::new(from_godot(here));
            self.player.vel = vel;
        }
        if here != self.placed { // new, or moved by something else
            self.player.move_to(from_godot(here));
        }
        let space = Space { state, shape: self.shape.clone(), mask: self.base().get_collision_mask(), exclude: array![self.base().get_rid()] };
        let input = Input {
            yaw: self.yaw, pitch: self.pitch, forward: self.move_input.y as f64, side: self.move_input.x as f64,
            crouch: self.crouch, sprint: self.sprint, ..self.pressed
        };
        self.pressed = Input::default();
        let ducked = self.player.ducked;
        self.player.step(&input, &self.params, &space);

        let (pos, vel) = (to_godot(self.player.pos), to_godot(self.player.vel));
        self.base_mut().set_global_position(pos);
        self.placed = self.base().get_global_position();
        self.base_mut().set_velocity(vel);
        if ducked != self.player.ducked { self.fit_collider(); }
        for e in self.player.events.clone() {
            self.base_mut().emit_signal("moved", &[GString::from(e.kind.name()).to_variant(), e.speed.to_variant()]);
        }
    }

    fn fit_collider(&mut self) {
        let height = self.player.hull().max[1];
        let Some(collider) = &mut self.collider else { return };
        collider.set_position(to_godot([0.0, height / 2.0, 0.0]));
        if let Some(mut b) = collider.get_shape().and_then(|s| s.try_cast::<BoxShape3D>().ok()) { b.set_size(to_godot([32.0, height, 32.0])); }
    }

    /// Start over at the node's current position.
    #[func]
    fn reset(&mut self) {
        self.player = Player::new(from_godot(self.base().get_global_position()));
        self.pressed = Input::default();
        self.fit_collider();
    }
    /// Metres per second. Use this for launch pads and knockback.
    #[func]
    fn launch(&mut self, velocity: Vector3) { self.player.launch(from_godot(velocity)); }

    /// Returns false if the name is unknown. See `preset_names`.
    #[func]
    fn use_preset(&mut self, name: String) -> bool {
        match Params::preset(&name) { Some(p) => { self.params = p; true } None => false }
    }
    #[func]
    fn preset_names() -> PackedStringArray { PRESETS.iter().map(|p| GString::from(*p)).collect() }
    /// Names are the ones in params.json. Returns false if the name is unknown.
    #[func]
    fn set_param(&mut self, name: String, value: f64) -> bool { self.params.get_mut(&name).map(|v| *v = value).is_some() }
    /// Returns NaN if the name is unknown.
    #[func]
    fn get_param(&self, name: String) -> f64 { self.params.get(&name).unwrap_or(f64::NAN) }

    /// "ground", "crouch", "slide", "air", "wall run", "climb", "mantle" or "grapple".
    #[func]
    fn state(&self) -> GString { self.player.state().name().into() }
    /// Horizontal speed in inches per second, the unit used in the Legendary Movement docs.
    #[func]
    fn speed(&self) -> f64 { self.player.speed() }
    /// Camera height above the node, in metres. Ease toward it.
    #[func]
    fn eye_height(&self) -> f64 { self.player.eye_height() * METRES_PER_UNIT }
    /// Vertical snap from a stair this tick, in metres, for the camera to smooth.
    #[func]
    fn step_offset(&self) -> f64 { self.player.step_offset * METRES_PER_UNIT }
    /// Radians the wall you're running on bent this tick. Add it to yaw so the view follows the wall.
    #[func]
    fn wall_turn(&self) -> f64 { self.player.wall_turn }
    #[func]
    fn is_grappling(&self) -> bool { self.player.grapple_point().is_some() }
    /// Where the hook is or is heading. Only meaningful while grappling.
    #[func]
    fn grapple_point(&self) -> Vector3 { self.player.grapple_point().map(|g| to_godot(g.0)).unwrap_or_default() }
    /// Outward normal of the wall being run or climbed, or zero.
    #[func]
    fn wall_normal(&self) -> Vector3 {
        let n = self.player.wall_normal().unwrap_or_default();
        Vector3::new(n[0] as f32, n[1] as f32, n[2] as f32)
    }
}
