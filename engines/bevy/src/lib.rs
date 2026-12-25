//! Legendary Movement in Bevy, colliding through [`bevy_rapier3d`]. One Bevy unit is one metre.
//!
//! Add [`LegendaryMovementPlugin`] next to `RapierPhysicsPlugin`, put a [`LegendaryMovement`] on an entity with a `Transform` at its
//! feet, and fill in [`LegendaryMovement::input`] each frame. It moves 60 times a second in `FixedUpdate`.
use bevy::prelude::*;
use bevy_rapier3d::parry::{bounding_volume::Aabb, query::{cast_shapes, contact, Ray, ShapeCastOptions}, shape::Cuboid};
use bevy_rapier3d::prelude::{QueryFilter, RapierQueryPipeline, ReadRapierContext};
use bevy_rapier3d::rapier::{math::Pose, prelude::Collider as RapierCollider};
use legendary_movement::{Hull, Input, Params, Player, Trace, World as Solid, GAP, METRES_PER_UNIT};

pub use legendary_movement;

type V = legendary_movement::Vec3;

pub fn to_bevy(v: V) -> Vec3 { Vec3::from_array(v.map(|c| (c * METRES_PER_UNIT) as f32)) }
pub fn from_bevy(v: Vec3) -> V { v.to_array().map(|c| c as f64 / METRES_PER_UNIT) }
fn direction(v: Vec3) -> V { v.as_dvec3().normalize().to_array() }

/// Moves the entity it is on. The entity's own collider, if it has one, is ignored.
#[derive(Component)]
#[require(Transform)]
pub struct LegendaryMovement {
    /// What the player is pressing. The `*_pressed` and `lurch` flags are kept until the next tick, then cleared.
    pub input: Input,
    pub params: Params,
    /// The full state, including this tick's events. Call `player.launch()` for launch pads and knockback.
    pub player: Player,
    placed: Option<Vec3>, // where we last put the entity, to notice when something else moves it
}

impl Default for LegendaryMovement {
    fn default() -> Self { Self::new(Params::default()) }
}

impl LegendaryMovement {
    pub fn new(params: Params) -> Self { Self { input: Input::default(), params, player: Player::new([0.0; 3]), placed: None } }
}

/// Runs [`tick`] in `FixedUpdate` and sets the fixed rate to 60 Hz.
pub struct LegendaryMovementPlugin;

impl Plugin for LegendaryMovementPlugin {
    fn build(&self, app: &mut App) { app.insert_resource(Time::<Fixed>::from_hz(60.0)).add_systems(FixedUpdate, tick); }
}

/// Advance every player by 1/60 s.
pub fn tick(rapier: ReadRapierContext, mut players: Query<(Entity, &mut LegendaryMovement, &mut Transform)>) {
    let Ok(rapier) = rapier.single() else { return };
    for (entity, mut body, mut transform) in &mut players {
        let body = &mut *body;
        let here = from_bevy(transform.translation);
        if body.placed.is_none() { // new: climb heights count from here
            let vel = std::mem::replace(&mut body.player, Player::new(here)).vel;
            body.player.vel = vel;
        }
        if body.placed != Some(transform.translation) { body.player.move_to(here); }
        let filter = QueryFilter::default().exclude_sensors().exclude_collider(entity).exclude_rigid_body(entity);
        rapier.with_query_pipeline(filter, |query| body.player.step(&body.input, &body.params, &Space { query }));
        body.input = Input { jump_pressed: false, grapple_pressed: false, lurch: false, ..body.input };
        transform.translation = to_bevy(body.player.pos);
        body.placed = Some(transform.translation);
    }
}

/// Rapier's colliders as a Legendary Movement world.
pub struct Space<'a> { pub query: RapierQueryPipeline<'a> }

/// The hull as a Rapier shape, and where its centre goes.
fn hull_at(at: V, hull: &Hull) -> (Pose, Cuboid) {
    let center = std::array::from_fn(|i| at[i] + (hull.max[i] + hull.min[i]) / 2.0);
    (Pose::from_translation(to_bevy(center)), Cuboid::new(to_bevy(std::array::from_fn(|i| (hull.max[i] - hull.min[i]) / 2.0))))
}

impl Space<'_> {
    /// Every collider that may touch a hull moving between two places.
    fn near(&self, from: V, to: V, hull: &Hull) -> Vec<&RapierCollider> {
        let area = Aabb::new(
            to_bevy(std::array::from_fn(|i| from[i].min(to[i]) + hull.min[i] - 4.0 * GAP)),
            to_bevy(std::array::from_fn(|i| from[i].max(to[i]) + hull.max[i] + 4.0 * GAP)),
        );
        self.query.query_pipeline.intersect_aabb_conservative(area).map(|(_, c)| c).collect()
    }

    /// Whether the hull is really inside something. Rapier's yes-or-no overlap test also says yes to near misses.
    fn inside(near: &[&RapierCollider], at: V, hull: &Hull) -> bool {
        let (place, shape) = hull_at(at, hull);
        let deep = -(GAP * METRES_PER_UNIT) as f32 / 4.0;
        near.iter().any(|c| matches!(contact(c.position(), c.shape(), &place, &shape, 0.0), Ok(Some(hit)) if hit.dist < deep))
    }

    /// The true surface at a contact. In 32-bit, sweeps give slightly tilted normals, and at an edge they give one that
    /// lies between the two faces. A short ray finds the exact face, or shows that there is none.
    fn surface(c: &RapierCollider, point: Vec3, normal: Vec3, from: V, to: V, hull: &Hull) -> (V, V) {
        let face = c.shape().cast_ray_and_get_normal(c.position(), &Ray::new(point + normal * 0.02, -normal), 0.04, true);
        let point = from_bevy(point);
        let moving = to_bevy(std::array::from_fn(|i| to[i] - from[i])).normalize_or_zero();
        let normal = match face {
            Some(f) if f.normal.dot(normal) > 0.999 => f.normal,
            _ if normal.abs().max_element() > 0.999 => normal, // right on the rim of a flat face, where the ray can miss
            // An edge beside the player, such as a wall corner while checking for floor, isn't in the way.
            _ if normal.dot(moving) > -0.001 => normal,
            _ => return (point, hull.edge_normal(from, to, point)),
        };
        // Tidy up floors and straight walls: a tilt of 0.0001 is enough to catch on.
        let normal = if normal.abs().max_element() > 0.99999 { normal.round() } else { normal };
        (point, direction(normal))
    }
}

impl Solid for Space<'_> {
    fn trace(&self, from: V, to: V, hull: &Hull) -> Trace {
        let motion = to_bevy(std::array::from_fn(|i| to[i] - from[i]));
        if *hull == Hull::POINT {
            return match self.query.cast_ray_and_get_normal(to_bevy(from), motion, 1.0, true) {
                Some((_, hit)) => Trace::from_contact(from, to, hull, from_bevy(hit.point), direction(hit.normal)),
                None => Trace::miss(to),
            };
        }
        let near = self.near(from, to, hull);
        if Self::inside(&near, from, hull) {
            let stuck = Self::inside(&near, to, hull);
            return Trace { fraction: if stuck { 0.0 } else { 1.0 }, normal: None, start_solid: true, end: if stuck { from } else { to } };
        }
        if from == to { return Trace::miss(to); }

        // Sweep a slightly smaller box, so what the player already rests against does not stop it at the start.
        let (start, small) = hull_at(from, &hull.shrunk(GAP));
        let mut blocked = 1.0;
        for c in &near {
            if let Ok(Some(hit)) = cast_shapes(c.position(), Vec3::ZERO, c.shape(), &start, motion, &small, ShapeCastOptions::with_max_time_of_impact(blocked)) {
                blocked = hit.time_of_impact;
            }
        }
        // Then ask what is within reach there, and work out exactly where the full hull meets it.
        let reach = (1.5 * GAP * METRES_PER_UNIT) as f32;
        let meet = |fraction: f64| {
            let (place, full) = hull_at(std::array::from_fn(|i| from[i] + (to[i] - from[i]) * fraction), hull);
            Trace::from_contacts(from, to, hull, near.iter().filter_map(|c| {
                let hit = contact(c.position(), c.shape(), &place, &full, reach).ok()??;
                Some(Self::surface(c, hit.point1, hit.normal1, from, to, hull))
            }))
        };
        let trace = meet(blocked as f64);
        // Now and then a sweep reports a hit much too early, where there is nothing. Look at the end of the move too.
        if trace.normal.is_none() && blocked < 1.0 { meet(1.0) } else { trace }
    }
}
