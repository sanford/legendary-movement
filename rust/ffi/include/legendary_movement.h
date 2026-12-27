/* Legendary Movement: first-person movement inspired by Titanfall and Apex Legends.
 * MIT license. https://github.com/sanford/legendary-movement
 *
 * Units are inches and seconds, angles are radians. Y is up. Yaw 0 faces -Z and grows to the left.
 * Call sm_step exactly 60 times per simulated second.
 *
 * Pointers from sm_*_new belong to you: pass each to its sm_*_free once. Passing NULL is always safe.
 * A player must only be used from one thread at a time. */
#ifndef LEGENDARY_MOVEMENT_H
#define LEGENDARY_MOVEMENT_H

#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

typedef struct SmPlayer SmPlayer;
typedef struct SmParams SmParams;

typedef struct SmVec3 { double x, y, z; } SmVec3;

typedef struct SmTrace {
    double fraction;     /* how far the sweep got, 0 to 1. Starts as 1 */
    SmVec3 end;          /* where the box stopped, just short of the surface. Starts as `to` */
    SmVec3 normal;       /* unit normal pointing out of the surface that was hit */
    int32_t hit;         /* 1 if `normal` is set. Leave 0 if nothing was hit, or if stuck inside something */
    int32_t start_solid; /* 1 if the box was already inside something. Only touching does not count */
} SmTrace;

/* Your engine's collision: sweep the box (from + min .. from + max) to `to`, and describe the first hit in `out`.
 * `out` arrives filled in as a miss, so do nothing if nothing was hit. When min and max are zero it is a ray.
 * Must not throw or unwind. `user` is whatever you passed to sm_step. */
typedef void (*SmTraceFn)(void *user, const SmVec3 *from, const SmVec3 *to, const SmVec3 *min, const SmVec3 *max, SmTrace *out);

/* Fills in `out` for you from what your engine touched, so you don't have to work out where the box stops.
 * Most engines call a box that rests on the floor "stuck", so don't sweep it at full size:
 *   1. Shrink the box by SM_GAP on every side. If that overlaps something at `from`, set start_solid and stop. If it's
 *      stuck at `to` as well, also set fraction to 0 and end to `from`.
 *   2. Sweep the shrunk box, and call this for what it hits.
 *   3. One hit hides the other walls of a corner. So from where it stopped, sweep it 3 * SM_GAP further along each axis it
 *      was moving on, one at a time, and call this for each hit.
 * Pass the same from, to, min and max you were given. `point` is on the surface and `normal` points out of it.
 * `face` is 1 if a short ray at `point` finds a surface facing `normal`, or 0 at an edge or corner.
 * For a ray (min and max are zero), cast it and call this once with face 1. engines/unreal is a worked example. */
#define SM_GAP (1.0 / 32)
void sm_trace_contact(const SmVec3 *from, const SmVec3 *to, const SmVec3 *min, const SmVec3 *max, SmVec3 point, SmVec3 normal, int32_t face, SmTrace *out);

typedef struct SmInput {
    double yaw, pitch;       /* view direction */
    double forward, side;    /* -1 to 1. Right is positive */
    int32_t jump_pressed;    /* went down this tick */
    int32_t crouch;          /* held */
    int32_t sprint;          /* held. Not needed while autoSprint is 1 */
    int32_t grapple_pressed; /* went down this tick */
    int32_t lurch;           /* a movement KEY went down this tick. Leave 0 for analog sticks */
} SmInput;

typedef enum SmStateKind {
    SM_GROUND, SM_CROUCH, SM_SLIDE, SM_AIR, SM_WALL_RUN, SM_CLIMB, SM_MANTLE, SM_GRAPPLE
} SmStateKind;

typedef struct SmState {
    SmVec3 pos, vel;         /* feet position, and velocity in inches per second */
    SmVec3 wall_normal;      /* valid while on_wall */
    SmVec3 grapple_point;    /* valid while grappling */
    double speed;            /* horizontal */
    double eye_height;       /* above pos. Ease toward it */
    double hull_height;      /* 72 standing, 47 crouched. The box is 32 wide */
    double step_offset;      /* vertical snap from a stair this tick, for the camera to smooth */
    double wall_turn;        /* radians the wall you run on bent this tick. Add it to yaw to follow the wall */
    double slide_cooldown;   /* seconds until slides boost again */
    int64_t tick;
    int32_t state;           /* SmStateKind */
    int32_t grounded, on_wall, grappling;
    int32_t event_count;     /* events from the last step, for sm_player_event */
} SmState;

typedef enum SmEventKind {        /* meaning of SmEvent.value */
    SM_EVENT_JUMP, SM_EVENT_HOP, SM_EVENT_SLIDE_JUMP, SM_EVENT_DOUBLE_JUMP,
    SM_EVENT_LAND,                /* falling speed */
    SM_EVENT_SLIDE,               /* boost, 0 while cooling down */
    SM_EVENT_LURCH,               /* degrees turned */
    SM_EVENT_WALL_START, SM_EVENT_WALL_END,
    SM_EVENT_WALL_KICK,           /* speed gained */
    SM_EVENT_WALL_JUMP,           /* speed gained */
    SM_EVENT_CLIMB_START, SM_EVENT_CLIMB_END,
    SM_EVENT_WALL_BOUNCE,         /* extra height */
    SM_EVENT_MINI_BOUNCE,         /* extra height */
    SM_EVENT_WALL_PUSH,           /* height above last footing */
    SM_EVENT_MANTLE,
    SM_EVENT_SUPERGLIDE,          /* ticks between jump and crouch */
    SM_EVENT_SUPERGLIDE_MISS,     /* ticks crouch was late, or 0 for other mistakes */
    SM_EVENT_GRAPPLE_START, SM_EVENT_GRAPPLE_RELEASE, SM_EVENT_GRAPPLE_END, SM_EVENT_GRAPPLE_MISS,
    SM_EVENT_MANTLE_BOOST
} SmEventKind;

typedef struct SmEvent { int32_t kind; int64_t tick; double speed, value; } SmEvent;

/* Presets: "All moves", "Titanfall-inspired, multiplayer", "Titanfall-inspired, campaign", "Apex-inspired", "Forgiving".
 * NULL gives the defaults. Returns NULL if the name is unknown. */
SmParams *sm_params_new(const char *preset);
void sm_params_free(SmParams *params);
/* Names are the ones in params.json, such as "sprintSpeed". Returns 1, or 0 if the name is unknown. */
int32_t sm_params_set(SmParams *params, const char *name, double value);
/* Returns NaN if the name is unknown. */
double sm_params_get(const SmParams *params, const char *name);
int32_t sm_params_count(void);

SmPlayer *sm_player_new(SmVec3 pos);
SmPlayer *sm_player_clone(const SmPlayer *player); /* save a moment, for replays or rollback */
void sm_player_free(SmPlayer *player);
void sm_player_set(SmPlayer *player, SmVec3 pos, SmVec3 vel); /* teleport, knock back, launch. Over 140 up leaves the ground */

void sm_player_restore_air(SmPlayer *player);  /* give back a double jump and wall-run lift, as landing does. For launch pads */
void sm_player_keep_sliding(SmPlayer *player); /* if crouched on the ground, slide again, without a boost. For boost strips */

/* Advance one tick. Calls `trace` a few times before returning, always on this thread. */
void sm_step(SmPlayer *player, const SmInput *input, const SmParams *params, SmTraceFn trace, void *user);
void sm_player_state(const SmPlayer *player, SmState *out);
/* The wall you'll touch within `seconds` (0.25 is good), to lean the camera before contact. Returns 1 and fills in its normal
 * and how close it is, 0 to 1. Returns 0 if there is none, or it can't be run on, or you're on the ground, a wall or a rope. */
int32_t sm_player_predict_wall(const SmPlayer *player, const SmParams *params, double seconds, SmTraceFn trace, void *user, SmVec3 *normal, double *closeness);
/* For showing wall bounces: returns 1 while climbing, or in the air about to reach a wall. Fills in the feet's height above the
 * last footing, and what a jump there does: 0 mini-bounce, 1 wall bounce (the "green zone"), 2 only a push. The green zone runs
 * from "bounceLow" to "bounceHigh". Returns 0 otherwise, or with "climb" or "wallBounce" off. */
int32_t sm_player_climb_gauge(const SmPlayer *player, const SmParams *params, SmTraceFn trace, void *user, double *height, int32_t *zone);
/* Seconds until the grapple can be thrown again, with "grappleCooldown" set. It counts from when the last one ended. 0 means ready. */
double sm_player_grapple_cooldown(const SmPlayer *player);
/* Returns 1, or 0 if there is no such event. */
int32_t sm_player_event(const SmPlayer *player, int32_t index, SmEvent *out);

#ifdef __cplusplus
}
#endif
#endif
