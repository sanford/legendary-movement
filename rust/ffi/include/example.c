/* Runs, slides and jumps on a flat floor. Also the test for the C interface.
 *   cargo build -p legendary-movement-ffi --release
 *   cc ffi/include/example.c -Iffi/include -Ltarget/release -llegendary_movement -Wl,-rpath,target/release -o example && ./example */
#include "legendary_movement.h"
#include <math.h>
#include <stdio.h>

/* A world that is just a floor at y = *user. Yours would call the engine's box sweep here. */
static void floor_trace(void *user, const SmVec3 *from, const SmVec3 *to, const SmVec3 *min, const SmVec3 *max, SmTrace *out) {
    const double gap = 1.0 / 32, a = from->y + min->y - *(double *)user, b = to->y + min->y - *(double *)user;
    (void)max;
    if (a < 0) { out->start_solid = 1; if (b <= 0) { out->fraction = 0; out->end = *from; } return; }
    if (b >= a || b >= gap) return;
    double f = (a - gap) / (a - b);
    if (f < 0) f = 0;
    out->fraction = f;
    out->end.x = from->x + (to->x - from->x) * f;
    out->end.y = from->y + (to->y - from->y) * f;
    out->end.z = from->z + (to->z - from->z) * f;
    out->normal.y = 1;
    out->hit = 1;
}

/* The same floor, told to the library as something the box touched. */
static void touch_trace(void *user, const SmVec3 *from, const SmVec3 *to, const SmVec3 *min, const SmVec3 *max, SmTrace *out) {
    SmVec3 point = {0, 0, 0}, up = {0, 1, 0};
    point.y = *(double *)user;
    sm_trace_contact(from, to, min, max, point, up, 1, out);
}

/* A wall 40 to the right, facing you. */
static void wall_trace(void *user, const SmVec3 *from, const SmVec3 *to, const SmVec3 *min, const SmVec3 *max, SmTrace *out) {
    SmVec3 point = {40, 0, 0}, left = {-1, 0, 0};
    (void)user;
    sm_trace_contact(from, to, min, max, point, left, 1, out);
}

int main(void) {
    double ground = 0, top = 0;
    int slid = 0, jumped = 0;
    SmVec3 start = {0, 1, 0};
    SmPlayer *player = sm_player_new(start);
    SmParams *params = sm_params_new("Titanfall-inspired, multiplayer");
    SmState s;
    if (sm_params_new("no such preset") || sm_params_set(params, "nope", 1) || !sm_params_set(params, "slideBoost", 150)) return 1;

    for (int i = 0; i < 180; i++) {
        SmInput in = {0};
        in.forward = 1;
        in.crouch = i >= 60 && i < 90;
        in.jump_pressed = i == 80;
        sm_step(player, &in, params, floor_trace, &ground);
        sm_player_state(player, &s);
        if (s.speed > top) top = s.speed;
        for (int e = 0; e < s.event_count; e++) {
            SmEvent ev;
            sm_player_event(player, e, &ev);
            slid |= ev.kind == SM_EVENT_SLIDE && fabs(ev.value - 140) < 0.01;
            jumped |= ev.kind == SM_EVENT_SLIDE_JUMP;
            printf("tick %3d: event %d, speed %.0f, value %.0f\n", (int)ev.tick, ev.kind, ev.speed, ev.value);
        }
    }
    printf("top speed %.1f, ended at z %.1f doing %.1f\n", top, s.pos.z, s.speed);
    SmPlayer *other = sm_player_new(start);
    SmState t;
    for (int i = 0; i < 60; i++) {
        SmInput in = {0};
        in.forward = 1;
        sm_step(other, &in, params, touch_trace, &ground);
    }
    sm_player_state(other, &t);
    sm_player_free(other);
    if (!t.grounded || t.speed < 200) return 1;
    SmVec3 high = {0, 100, 0}, across = {200, 0, -200}, normal = {0, 0, 0};
    double close = 0;
    SmPlayer *flying = sm_player_new(high);
    sm_player_set(flying, high, across);
    if (!sm_player_predict_wall(flying, params, 0.25, wall_trace, NULL, &normal, &close) || normal.x != -1 || close < 0.4 || close > 0.6) return 1;
    if (sm_player_predict_wall(flying, params, 0.05, wall_trace, NULL, &normal, &close)) return 1; /* too soon to see it */
    double height = -1;
    int32_t zone = -1;
    if (sm_player_climb_gauge(flying, params, wall_trace, NULL, &height, &zone)) return 1; /* this preset doesn't climb */
    sm_params_set(params, "climb", 1);
    sm_params_set(params, "wallBounce", 1);
    if (!sm_player_climb_gauge(flying, params, wall_trace, NULL, &height, &zone) || height < 0 || zone < 0 || zone > 2) return 1;
    sm_params_set(params, "wallBounce", 0);
    if (sm_player_climb_gauge(flying, params, wall_trace, NULL, &height, &zone)) return 1; /* nothing to show */
    sm_player_free(flying);
    sm_player_free(player);
    sm_params_free(params);
    return !(slid && jumped && top > 395 && top < 401 && s.grounded && sm_params_count() > 90);
}
