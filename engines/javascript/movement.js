// The movement in plain JavaScript: a port of rust/legendary-movement/src/movement.rs, for reading, changing, or going without
// wasm. It has the same functions as src/movement.js, which runs the Rust. No rendering, no DOM, no clock: step(player, input,
// params, world) advances one fixed tick, so the same inputs always give the same run. test/port.test.js holds it to the recorded runs.
import { TICK } from '../../src/params.js';
import { add, cross, dot, flat, len, len2, norm, scale, sub } from '../../src/world.js';

const GRAVITY = 800;
const MIN = [-16, 0, -16];
const STAND = 72, CROUCH = 47;
const GROUND_NORMAL = 0.7;   // steeper than ~45° is not ground
const WALL_NORMAL = 0.3;     // |normal.y| below this can be wall-run
const FACING = 0.7;          // cos 45.57°: how squarely you must look at a wall to climb it
const REGRAB = 0.9;          // cos 25.84°: walls turned less than this count as the same wall
const HOLD_GRIP = 1800;      // hu/s²: how fast a run stops you falling
const HOLD_SINK = 200;       // hu/s: how fast you sink once a run has lost its hold
const PULL_HEIGHT = 40;      // grapple pulls from the chest

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const remap = (v, a, b, c, d) => (b <= a ? (v < a ? c : d) : lerp(c, d, clamp((v - a) / (b - a), 0, 1)));
const maxs = (s) => [16, s.ducked ? CROUCH : STAND, 16];
export const eyeHeight = (s) => (s.ducked ? 38 : 60);

export const forwardVec = (yaw, pitch = 0) => [-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];
export const rightVec = (yaw) => [Math.cos(yaw), 0, -Math.sin(yaw)];

export const emptyInput = () => ({
  yaw: 0, pitch: 0, forward: 0, side: 0,   // move axes, -1..1
  jumpPressed: false, crouch: false, sprint: false, grapplePressed: false,
  lurch: false,                            // a movement KEY went down this tick (sticks never lurch)
});

export function createPlayer(pos = [0, 0, 0]) {
  return {
    pos: [...pos], vel: [0, 0, 0], tick: 0,
    grounded: false, ducked: false, sliding: false,
    airJumps: 0, jumpBuffer: 0, coyoteUntil: -1, jumpTick: -1e6, landTick: -1e6,
    slideReadyTick: 0,
    wall: null,                 // { normal, startTick } while wall-running
    lastWall: null,             // { normal, y } since last touching ground
    wallCoyoteUntil: -1, wallLift: true,
    grapple: null,              // { point, dir, startTick, attachTick, baseSpeed, entryRise, rope, closing, reeled, slowTicks, blockedTicks }
    grappleReadyTick: 0,
    launch: 0,                  // upward speed from the last grapple still to ease off
    mantle: null,
    climb: null,                // { normal, startTick, y } while climbing
    lastClimb: null,            // { normal, y } since last touching ground
    climbBase: pos[1],          // climb zones are measured from here: normally your last footing
    fatigued: false, crouchWas: false, glideJumpTick: -1e6,
    stepOffset: 0,              // vertical snap this tick, so a camera can smooth it
    wallTurn: 0,                // radians the wall you're running on bent this tick, so the view can follow it
    events: [],
  };
}

/** Set the velocity from outside: launch pads, knockback, explosions. Lets go of a wall or ledge. Over 140 up leaves the ground. */
export function launch(s, vel) {
  s.vel = [...vel];
  s.mantle = s.climb = s.wall = null;
  if (vel[1] > 140) Object.assign(s, { grounded: false, sliding: false, jumpBuffer: 0, coyoteUntil: -1, wallCoyoteUntil: -1, launch: 0 });
}

/** Give back a double jump and the lift at the start of a wall run, as landing does. Good for launch pads. */
export function restoreAir(s) { s.airJumps = Math.max(1, s.airJumps); s.wallLift = true; }

/** If the player is crouched on the ground, get a slide going again without a boost. Good for boost strips. */
export function keepSliding(s) { if (s.grounded && s.ducked) s.sliding = true; }

/** Put the player somewhere else, keeping their speed. A small move (a lift, a push) carries on with what they were doing; a big one lets go of everything. */
export function moveTo(s, pos) {
  const by = sub(pos, s.pos);
  s.pos = [...pos];
  if (len(by) <= 32) {
    if (s.mantle) { s.mantle.from = add(s.mantle.from, by); s.mantle.to = add(s.mantle.to, by); }
    return;
  }
  Object.assign(s, { mantle: null, climb: null, wall: null, grapple: null, lastWall: null, lastClimb: null, climbBase: pos[1], jumpBuffer: 0, coyoteUntil: -1, wallCoyoteUntil: -1, launch: 0 });
}

export const stateName = (s) => s.mantle ? 'mantle' : s.climb ? 'climb' : s.grapple?.attachTick != null ? 'grapple' : s.wall ? 'wall run'
  : s.sliding && s.grounded ? 'slide' : !s.grounded ? 'air' : s.ducked ? 'crouch' : 'ground';

/** Switched off? A move that isn't mentioned is on. */
const off = (v) => v != null && !v;

export function step(s, input, P, world) {
  advance(s, input, P, world);
  s.crouchWas = input.crouch;
  if (s.grounded || s.pos[1] < s.climbBase) s.climbBase = s.pos[1];
  return s;
}

function advance(s, input, P, world) {
  s.tick++;
  s.events = [];
  s.stepOffset = 0;
  s.wallTurn = 0;
  const ticks = (sec) => Math.round(sec / TICK);
  const emit = (type, data = {}) => s.events.push({ type, tick: s.tick, speed: len2(s.vel), ...data });
  const forward = forwardVec(input.yaw), right = rightVec(input.yaw);
  const wishRaw = add(scale(forward, input.forward), right, input.side);
  const wishAmount = Math.min(1, len(wishRaw));
  const wish = norm(wishRaw);
  const crouchPressed = input.crouch && !s.crouchWas;
  const ctx = { s, input, P, world, emit, ticks, forward, right, wish, wishAmount, crouchPressed };

  if (s.mantle) return mantleMove(ctx);

  duck(ctx);
  grappleInput(ctx);
  jump(ctx);

  if (off(P.slide)) s.sliding = false;
  if (s.sliding && s.grounded) slideForces(ctx);
  endSlideIfDone(ctx);

  const gravity = GRAVITY * P.gravityScale * gravityFactor(ctx);
  const wasGrounded = s.grounded;
  if (!s.grounded) s.vel[1] -= gravity * TICK * 0.5;

  if (s.grounded || s.wall || s.climb) s.launch = 0;
  if (s.grapple?.attachTick != null) grappleMove(ctx);
  else if (s.climb) climbMove(ctx);
  else if (s.wall) wallMove(ctx);
  else if (s.grounded) groundMove(ctx);
  else airMove(ctx);

  if (!s.grounded && !wasGrounded) s.vel[1] -= gravity * TICK * 0.5;
  categorize(ctx, wasGrounded);
  if (s.jumpBuffer > 0) s.jumpBuffer--;
}

// ---------------------------------------------------------------- shared helpers

function trace(ctx, from, to) { return ctx.world.trace(from, to, MIN, maxs(ctx.s)); }

/** Accelerate toward wish without ever raising total speed beyond max(wishSpeed, current). */
function accelCapped(vel, wish, wishSpeed, accel) {
  if (wishSpeed - dot(vel, wish) <= 0) return vel;
  const cap = Math.max(wishSpeed, len(vel));
  const v = add(vel, wish, accel * TICK), l = len(v);
  return l > cap ? scale(v, cap / l) : v;
}

/** Quake-style accelerate: only the component along wish is capped. */
function accelAlong(vel, wish, wishSpeed, accel) {
  const room = wishSpeed - dot(vel, wish);
  return room <= 0 ? vel : add(vel, wish, Math.min(room, accel * TICK));
}

const clip = (v, n) => add(v, n, -Math.min(0, dot(v, n)));

/** Move with velocity, sliding along whatever is hit. onHit may return true to stop, or 'turned' if it changed the velocity itself. */
function slideMove(ctx, onHit) {
  const { s } = ctx;
  let primal = [...s.vel];
  const planes = [];
  let base = [...s.vel], left = TICK;
  for (let bump = 0; bump < 4 && len(s.vel) > 0.01; bump++) {
    const t = trace(ctx, s.pos, add(s.pos, s.vel, left));
    if (t.fraction === 0 && !t.normal) { s.vel = [0, 0, 0]; return; } // embedded
    if (t.fraction > 0) { s.pos = t.end; base = [...s.vel]; if (t.fraction === 1) return; }
    left *= 1 - t.fraction;
    const answer = onHit?.(t.normal);
    if (answer === 'turned') { primal = base = [...s.vel]; planes.length = 0; continue; }
    if (answer) return;
    if (t.fraction > 0) planes.length = 0;
    planes.push(t.normal);
    let next = null;
    for (const n of planes) {
      const v = clip(base, n);
      if (planes.every((m) => dot(v, m) >= -0.01)) { next = v; break; }
    }
    if (!next && planes.length === 2) { const d = norm(cross(planes[0], planes[1])); next = scale(d, dot(d, base)); }
    s.vel = next ?? [0, 0, 0];
    if (dot(s.vel, primal) <= 0) { s.vel = [0, s.vel[1], 0]; return; }
  }
}

/** Bend horizontal momentum toward wish. Used by lurch and the double jump. */
function redirect(s, wish, from, maxDelta, strength, targetSpeed) {
  if (!len(wish)) return;
  const target = scale(norm(add(scale(from, 1 - strength), wish, targetSpeed * strength)), targetSpeed);
  let delta = sub(target, from);
  if (len(delta) > maxDelta) delta = scale(norm(delta), maxDelta);
  s.vel = add(s.vel, delta);
}

// ---------------------------------------------------------------- crouch and slide

function duck(ctx) {
  const { s, input, P, emit, crouchPressed } = ctx;
  const late = s.tick - s.glideJumpTick;
  if (crouchPressed && late <= (!off(P.mantleBoost) && !off(P.mantleJump) ? 4 : 8)) { emit('superglide miss', { why: `crouch ${late} ticks after jump` }); s.glideJumpTick = -1e6; }
  if (input.crouch) {
    const pressed = !s.ducked;
    s.ducked = true;
    if (pressed && s.grounded) startSlide(ctx);
  } else if (s.ducked && !s.sliding) {
    if (!ctx.world.trace(s.pos, s.pos, MIN, [16, STAND, 16]).startSolid) s.ducked = false;
  }
}

/** fall: how fast you landed, or 0 on the ground. Landing crouched from a jump needs far less speed. */
function startSlide({ s, P, emit, ticks }, fall = 0) {
  const speed = len2(s.vel);
  if (off(P.slide) || s.sliding || speed < (fall > P.slideAirFall ? Math.min(P.slideAirSpeed, P.slideStartSpeed) : P.slideStartSpeed)) return;
  s.sliding = true;
  let boost = 0;
  if (s.tick >= s.slideReadyTick && speed > 0) {
    boost = clamp(P.slideBoostCap - speed, 0, P.slideBoost);
    const k = (speed + boost) / speed;
    s.vel[0] *= k; s.vel[2] *= k;
  }
  // Every slide restarts the timer, so spamming slides never earns another boost.
  s.slideReadyTick = s.tick + ticks(P.slideCooldown);
  emit('slide', { boost });
}

function slideForces(ctx) {
  const { s, input, P, wish, world } = ctx;
  const speed = len2(s.vel);
  const braking = (len(wish) && dot(s.vel, wish) < 0) || (!input.crouch && speed > P.slideStandSpeed);
  const kept = Math.max(0, speed * P.slideDecay ** TICK - (braking ? P.slideBrake : P.slideDecel) * TICK);
  const k = speed > 0.1 ? kept / speed : 0;
  s.vel[0] *= k; s.vel[2] *= k;
  const g = world.trace(s.pos, add(s.pos, [0, -4, 0]), MIN, maxs(s));
  if (g.normal) {
    const f = g.normal[1] * GRAVITY * P.gravityScale * P.slideSlope * TICK;
    s.vel[0] += g.normal[0] * f; s.vel[2] += g.normal[2] * f;
  }
}

function endSlideIfDone({ s, input, P }) {
  if (!s.sliding) return;
  const speed = len2(s.vel);
  if (!s.grounded || speed < P.slideStopSpeed || (!input.crouch && speed <= P.slideStandSpeed)) s.sliding = false;
}

// ---------------------------------------------------------------- jumping

function jump(ctx) {
  const { s, input, P, emit } = ctx;
  if (input.jumpPressed) s.jumpBuffer = P.jumpBufferTicks + 1;
  if (!s.jumpBuffer) return;

  if (s.grapple) { // jump lets go
    letGo(ctx);
    s.jumpBuffer = 0;
    return;
  }
  if (s.climb) return climbJump(ctx);
  if (s.wall || s.tick <= s.wallCoyoteUntil) return wallJump(ctx);
  if (s.grounded || s.tick <= s.coyoteUntil) return groundJump(ctx);
  if (!input.jumpPressed || off(P.doubleJump) || s.airJumps <= 0) return;
  // Pressed a hair early? Save the press for the surface instead of spending the double jump.
  if (P.jumpBufferTicks > 0) {
    const t = trace(ctx, s.pos, add(s.pos, s.vel, P.jumpBufferTicks * TICK));
    if (t.normal && (t.normal[1] > GROUND_NORMAL || canClimb(ctx, t.normal, t.end) || canWallRun(ctx, t.normal, t.end))) return;
  }
  airJump(ctx);
}

function tookOff(s) {
  s.grounded = false; s.sliding = false; s.jumpBuffer = 0; s.coyoteUntil = -1; s.wallCoyoteUntil = -1;
  s.jumpTick = s.tick; s.wallLift = true; s.launch = 0;
}

function groundJump({ s, P, emit }) {
  let height = s.sliding ? P.slideJumpHeight : P.jumpHeight;
  const sinceLand = (s.tick - s.landTick) * TICK;
  const hop = sinceLand < P.skipTime;
  if (P.jumpFatigue) {
    if (s.fatigued) height = Math.min(height, remap(sinceLand, 0.15, 0.75, 16.3, P.jumpHeight));
    s.fatigued = true;
  } else if (hop) {
    height *= P.skipHeightFrac;
    const speed = len2(s.vel);
    if (speed > P.skipSpeedRetain) {
      const k = Math.max(P.skipSpeedRetain, speed - P.skipSpeedLoss) / speed;
      s.vel[0] *= k; s.vel[2] *= k;
    }
  }
  const type = hop ? 'hop' : s.sliding ? 'slide jump' : 'jump';
  s.vel[1] = Math.sqrt(2 * height * GRAVITY);
  tookOff(s);
  emit(type);
}

function airJump({ s, P, wish, emit }) {
  s.airJumps--;
  const full = Math.sqrt(2 * P.airJumpHeight * GRAVITY);
  if (s.vel[1] > 0 && s.vel[1] ** 2 >= (1 - P.airJumpMinFrac) * full ** 2) s.vel[1] += Math.sqrt(P.airJumpMinFrac) * full;
  else s.vel[1] = full;
  const h = flat(s.vel);
  redirect(s, wish, scale(norm(h), Math.min(len(h), P.airJumpHorz)), 2 * P.airJumpHorz, 1, P.airJumpHorz);
  s.jumpBuffer = 0; s.jumpTick = s.tick; s.wallLift = true;
  emit('double jump');
}

// ---------------------------------------------------------------- ground and air

function groundMove(ctx) {
  const { s, input, P, wish, wishAmount } = ctx;
  s.vel[1] = 0;
  if (s.sliding) {
    if (len(wish)) s.vel = accelCapped(s.vel, wish, len(s.vel), P.slideSteer);
  } else {
    const sprinting = !s.ducked && (P.sprintAnyWay ? wishAmount : input.forward) > 0.5 && (input.sprint || P.autoSprint);
    const max = (s.ducked ? P.crouchSpeed : sprinting ? P.sprintSpeed : P.walkSpeed) * wishAmount;
    // Linear friction. Along your input it only bites above top speed, so momentum bleeds instead of snapping.
    const along = dot(s.vel, wish), drop = P.groundDecel * TICK;
    if (along > max || !len(wish)) {
      const l = len(s.vel);
      s.vel = l ? scale(s.vel, Math.max(0, l - drop) / l) : s.vel;
    } else {
      const keep = scale(wish, along), perp = sub(s.vel, keep), l = len(perp);
      s.vel = l ? add(keep, perp, Math.max(0, l - drop) / l) : keep;
    }
    s.vel = accelCapped(s.vel, wish, max, P.groundAccel);
  }
  stepMove(ctx);
}

function stepMove(ctx) {
  const { s, P } = ctx;
  if (len(s.vel) < 0.01) return;
  const start = [...s.pos], vel = [...s.vel];
  slideMove(ctx);
  const low = { pos: s.pos, vel: s.vel };

  s.pos = trace(ctx, start, add(start, [0, P.stepHeight, 0])).end;
  s.vel = vel;
  slideMove(ctx);
  const down = trace(ctx, s.pos, add(s.pos, [0, -P.stepHeight, 0]));
  if (!down.startSolid) s.pos = down.end;
  const far = (q) => (q[0] - start[0]) ** 2 + (q[2] - start[2]) ** 2;
  if ((down.normal && down.normal[1] < GROUND_NORMAL) || far(low.pos) >= far(s.pos)) { s.pos = low.pos; s.vel = low.vel; }
  s.vel[1] = 0;

  // Stay glued when running down slopes and steps.
  const snap = trace(ctx, s.pos, add(s.pos, [0, -P.stepHeight, 0]));
  if (snap.fraction < 1 && !snap.startSolid && snap.normal[1] >= GROUND_NORMAL) {
    s.pos = snap.end;
    const rise = s.pos[1] - start[1], flatGround = snap.normal[1] > 0.99;
    if (flatGround && Math.abs(rise) > 1) {
      s.stepOffset = rise;
      if (s.sliding && rise > 0) {
        const speed = len2(s.vel), k = speed ? Math.max(0, speed - rise * P.slideStepLoss) / speed : 0;
        s.vel[0] *= k; s.vel[2] *= k;
      }
    }
  }
}

function airMove(ctx) {
  const { s, input, P, wish, wishAmount } = ctx;
  if (s.launch > 0) { // too much climb from a grapple eases off, at the rate extra speed does when running
    const ease = clamp(s.vel[1], 0, Math.min(s.launch, P.groundDecel * TICK));
    s.vel[1] -= ease;
    s.launch = s.vel[1] > 0 ? s.launch - ease : 0;
  }
  if (len(wish)) {
    // The heart of air strafing: only speed ALONG your input is capped, so input at right angles
    // to your motion keeps adding speed while you turn.
    const max = Math.min(P.airSpeedCap, P.sprintSpeed * wishAmount);
    // The tiny margin stops rounding from deciding what happens once you sit exactly on the cap.
    if (dot(s.vel, wish) < max - 1e-6) s.vel = accelAlong(s.vel, wish, max, P.airAccel);
    else {
      const h = accelCapped(flat(s.vel), wish, len2(s.vel), P.airRedirect);
      s.vel = [h[0], s.vel[1], h[2]];
    }
    if (input.lurch) lurch(ctx);
  }
  slideMove(ctx, (n) => tryMantle(ctx, n) || tryClimb(ctx, n) || tryWallRun(ctx, n) || (duckUnder(s, n) && 'turned'));
}

/** A ceiling that slopes down ahead of you steers you under it. Your speed over the ground is kept, not clipped. */
function duckUnder(s, n) {
  if (n[1] > -GROUND_NORMAL || n[1] < -0.999) return false; // too steep to follow, or flat
  const down = -(s.vel[0] * n[0] + s.vel[2] * n[2]) / n[1];
  if (down >= 0 || down >= s.vel[1]) return false;
  s.vel[1] = down;
  return true;
}

function lurch({ s, P, wish, emit }) {
  if (off(P.lurch)) return;
  const strength = P.lurchStrength * remap((s.tick - s.jumpTick) * TICK, P.lurchFullUntil, P.lurchZeroAt, 1, 0);
  if (strength <= 0) return;
  const h = flat(s.vel), before = Math.atan2(h[0], h[2]);
  redirect(s, wish, h, P.lurchMax * P.sprintSpeed, strength, len(h));
  let turn = Math.atan2(s.vel[0], s.vel[2]) - before;
  turn = Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) * 180 / Math.PI;
  if (turn > 3) emit('lurch', { turn });
}

function categorize(ctx, wasGrounded) {
  const { s, P, emit, ticks } = ctx;
  const flying = s.vel[1] > 140 || s.wall || s.climb || s.mantle || s.grapple?.attachTick != null;
  const t = flying ? null : trace(ctx, s.pos, add(s.pos, [0, -2, 0]));
  const ground = t && t.normal && t.normal[1] >= GROUND_NORMAL;
  if (ground) {
    s.pos = t.end;
    s.grounded = true;
    if (!wasGrounded) {
      const fall = -s.vel[1];
      s.landTick = s.tick; s.airJumps = P.airJumps; s.lastWall = null; s.lastClimb = null; s.wallLift = false; s.wallCoyoteUntil = -1;
      s.vel[1] = 0;
      emit('land', { fall });
      if (s.ducked) startSlide(ctx, fall);
    }
  } else {
    if (wasGrounded && s.grounded) { s.coyoteUntil = s.tick + ticks(P.coyoteTime); s.fatigued = false; } // ran off an edge
    s.grounded = false;
  }
}

// ---------------------------------------------------------------- wall running

function gravityFactor({ s, P }) {
  if (s.climb) return 0; // climbing does its own slipping
  if (s.wall) return clamp((s.tick - s.wall.startTick) * TICK / P.wallGravityRamp, 0, 1);
  if (s.grapple?.attachTick != null) return lerp(P.grappleGravMax, P.grappleGravMin, pullRamp(s, P));
  return 1;
}

/** Is there still wall at this height above the feet? */
const wallAt = ({ world, P }, pos, n, h) => {
  const from = add(pos, [0, h, 0]);
  return world.trace(from, add(from, n, -(24 + P.wallStickDist))).fraction < 1;
};

/** Is this face wide enough to run or climb, rather than the thin end of a wall? Looks both ways at knee height. */
function wideEnough({ world, P }, n, pos) {
  let wide = 0;
  for (let i = -4; i <= 4; i++) if (wallAt({ world, P }, add(pos, [-n[2], 0, n[0]], i * 12), n, 24)) wide++;
  return wide > 3;
}

/** Does the wall really have a face pointing this way? Your box can also touch a corner at an angle that no face has.
 * Only looks close by, or it finds the panel you left. One look can graze a corner, so it takes two. The second row is for
 * running along the top edge, where knee height is over the wall. */
function realFace({ world, P }, n, pos) {
  for (const h of [24, 2]) for (let i = -4, seen = 0; i <= 4; i++) {
    const from = add(add(pos, [-n[2], 0, n[0]], i * 6), [0, h, 0]), hit = world.trace(from, add(from, n, -(24 + P.wallStickDist))).normal;
    if (hit && dot(hit, n) > 0.999 && ++seen > 1) return true;
  }
  return false;
}

function canWallRun(ctx, n, pos) {
  const { s, P } = ctx;
  if (off(P.wallRun) || Math.abs(n[1]) > WALL_NORMAL || !wallAt(ctx, pos, n, 24)) return false;
  // Same wall again only from lower than last time, or one wall would be an endless ladder.
  if (s.lastWall && dot(s.lastWall.normal, n) > 0.9 && pos[1] >= s.lastWall.y) return false;
  return !trace(ctx, pos, add(pos, [0, -P.stepHeight, 0])).normal && wideEnough(ctx, n, pos); // not too close to the floor
}

/** Moving along a wall more than into it? Then forward keeps you running, unless you look almost straight at it. */
function keepsRunning({ s, P, forward }, n) {
  const into = dot(s.vel, n), along = len(flat(sub(s.vel, scale(n, into))));
  return along > -into && -dot(forward, n) <= Math.cos(P.wallUpAngle * Math.PI / 180);
}

/** Called on airborne contact. */
function tryWallRun(ctx, n) {
  const { s, P, emit, forward, input } = ctx;
  if (s.grapple || input.crouch || !canWallRun(ctx, n, s.pos)) return false; // crouch lets go of walls, so it doesn't take hold either
  if (!off(P.climb) && -dot(forward, n) >= FACING && !keepsRunning(ctx, n)) return false; // that's a climb, and it may be used up
  const before = len2(s.vel);
  s.vel = clip(s.vel, n);
  if (s.wallLift) { s.vel[1] += clamp(P.wallUpBoost - s.vel[1], 0, P.wallUpBoost); s.wallLift = false; }
  s.wall = { normal: n, startTick: s.tick, entrySpeed: before, pushTicks: 0 };
  s.lastWall = { normal: n, y: s.pos[1] };
  s.airJumps = P.airJumps;
  emit('wall');
  return true;
}

function leaveWall({ s, P, emit, ticks }, reason, push = P.wallFallAway, coyote = ticks(P.coyoteTime)) {
  s.wallKickInfo = s.wall;
  s.vel = add(s.vel, s.wall.normal, push);
  s.wall = null;
  s.wallCoyoteUntil = s.tick + coyote;
  emit('wall end', { reason });
}

function wallMove(ctx) {
  const { s, input, P, forward, right, wish } = ctx;
  const age = (s.tick - s.wall.startTick) * TICK;
  if (input.crouch) { leaveWall(ctx, 'crouch', P.wallFallAway, 1); return slideMove(ctx); }
  if (age > P.wallTime) { leaveWall(ctx, 'time'); return slideMove(ctx); }
  if (dot(wish, s.wall.normal) > 0.707) {
    if (++s.wall.pushTicks > 3) { leaveWall(ctx, 'pushed off'); return slideMove(ctx); }
  } else s.wall.pushTicks = 0;

  const n = s.wall.normal, up = [0, 1, 0];
  let slip = 1, vf = P.wallFriction;
  if (s.vel[1] < 0) {
    slip = remap(age, P.wallSlipStart, P.wallSlipStart + P.wallSlipTime, 1, 0);
    if (!len(wish)) vf *= 0.3;
  }
  const hk = Math.max(0, 1 - P.wallFriction * TICK), vk = Math.max(0, 1 - vf * slip * TICK);
  s.vel = [s.vel[0] * hk, s.vel[1] * vk, s.vel[2] * hk];

  // Facing the wall, forward means up. Facing along it, forward means along plus a little up.
  const facing = -dot(forward, n);
  let want;
  if (facing > Math.cos(P.wallUpAngle * Math.PI / 180) || facing < -0.707) {
    const side = norm(sub(right, scale(n, dot(right, n))));
    want = add(scale(side, input.side), up, Math.sign(facing) * input.forward);
  } else {
    // Looking well into the wall, the way you're already going counts for more than the view.
    const going = flat(s.vel), ahead = facing > 0.707 && len(going) > 50 ? going : forward;
    want = scale(norm(sub(ahead, scale(n, dot(ahead, n)))), input.forward);
    if (input.forward > 0) want[1] += input.forward * P.wallUpPush;
    if (input.side * dot(right, n) < 0) want[1] += Math.abs(input.side);
  }
  const h = flat(want), hAmt = Math.min(1, len(h));
  if (hAmt) s.vel = accelAlong(s.vel, norm(h), hAmt * (input.forward < 0 ? 50 : P.wallSpeed), P.wallAccel);
  if (want[1]) s.vel = accelAlong(s.vel, [0, Math.sign(want[1]), 0], Math.min(1, Math.abs(want[1])) * P.wallSpeedUp, P.wallAccelUp * slip);

  // Momentum holds you up: you rise, level off, and only sink once you slow down, let go of forward or start to slip.
  const speed = len(flat(sub(s.vel, scale(n, dot(s.vel, n)))));
  const hold = input.forward > 0 ? P.wallHold * remap(speed, 100, 250, 0, 1) * remap(age, P.wallSlipStart, P.wallSlipStart + P.wallSlipTime, 1, 0) : 0;
  const sink = -HOLD_SINK * (1 - hold);
  if (hold > 0 && s.vel[1] < sink) s.vel[1] = Math.min(sink, s.vel[1] + HOLD_GRIP * TICK);

  // Brake at the lip so a climbing arc doesn't carry you over the top by accident.
  if (s.vel[1] > 0 && !wallAt(ctx, s.pos, n, 40)) {
    if (tryMantle(ctx, n)) return;
    s.vel[1] = Math.max(0, s.vel[1] - 3000 * TICK);
  }

  s.vel = sub(s.vel, scale(n, dot(s.vel, n)));
  slideMove(ctx, (hit) => {
    if (hit[1] >= GROUND_NORMAL) s.wall = null;
    if (!s.wall) return false; // the floor can end the run and a corner follow in the same tick
    if (Math.abs(hit[1]) < WALL_NORMAL && dot(hit, s.wall.normal) > 0.5 && dot(hit, s.wall.normal) < 0.9999 && realFace(ctx, hit, s.pos)) { // inside curve
      const from = s.wall.normal;
      turnOnto(s, hit);
      s.wall.from = from;
      return 'turned';
    }
    return false;
  });
  if (!s.wall) return;

  // Hug the wall, following outside curves too.
  const t = trace(ctx, s.pos, add(s.pos, s.wall.normal, -P.wallStickDist));
  if (t.normal && Math.abs(t.normal[1]) < WALL_NORMAL && dot(t.normal, s.wall.normal) > 0.5) {
    // Just past an inside bend the panel you left is still in reach. Turning back onto it would stall you there.
    if (s.wall.from && dot(t.normal, s.wall.from) > 0.9999) return;
    const bends = dot(t.normal, s.wall.normal) < 0.9999;
    if (bends && !realFace(ctx, t.normal, t.end)) return; // a corner, not more curve: carry straight on, and off the end if this is it
    s.pos = t.end;
    if (bends) { turnOnto(s, t.normal); s.wall.from = null; }
  } else leaveWall(ctx, 'ran out', 0);
}

/** Carry speed around a bend rather than losing it to the corner. */
function turnOnto(s, n) {
  const speed = len2(s.vel), y = s.vel[1];
  const along = norm(flat(sub(s.vel, scale(n, dot(s.vel, n)))));
  s.vel = [along[0] * speed, y, along[2] * speed];
  const was = s.wall.normal;
  s.wallTurn += Math.atan2(was[2] * n[0] - was[0] * n[2], was[0] * n[0] + was[2] * n[2]);
  s.wall.normal = n;
  s.lastWall.normal = n;
}

function wallJump({ s, P, forward, wish, emit }) {
  const info = s.wall ?? s.wallKickInfo, n = info.normal;
  let out = P.wallJumpOut;
  const look = dot(forward, n), into = dot(wish, n);
  if (look < 0 && into < 0) out *= lerp(1, 0.2, look * into); // jumping straight into the wall is weak
  let impulse = scale(wish, P.wallJumpInput);
  impulse = add(impulse, n, -Math.min(0, dot(impulse, n)));
  impulse = add(impulse, n, Math.max(0, out - dot(impulse, n)));
  s.vel = add(s.vel, impulse);
  s.vel[1] += clamp(P.wallJumpUp - s.vel[1], 0, 1.5 * P.wallJumpUp);
  const held = s.tick - info.startTick;
  s.wall = null;
  tookOff(s);
  emit(held <= 5 ? 'wall kick' : 'wall jump', { ticks: held, gain: len2(s.vel) - info.entrySpeed });
}

/** The runnable wall (or any wall) you are about to touch, or null. Lets the camera lean in early. */
export function predictWall(s, P, world, seconds = 0.25, any = false) {
  if (s.grounded || s.wall || s.grapple) return null;
  const ctx = { s, P, world };
  const t = trace(ctx, s.pos, add(s.pos, flat(s.vel), seconds));
  return t.normal && (any ? Math.abs(t.normal[1]) < WALL_NORMAL : canWallRun(ctx, t.normal, t.end)) ? { normal: t.normal, closeness: 1 - t.fraction } : null;
}

// ---------------------------------------------------------------- climbing and wall bounce
//
// Every climb happens inside a band of height that starts at your last footing (climbBase):
//   0-19 mini-bounce, 19-47 "green zone" for real wall bounces, up to 147 plain climbing.
// Jumping low in the green zone launches highest. Each detach lowers the band, so one wall is not an endless ladder.

export const climbZone = (s, P) => {
  const h = s.pos[1] - s.climbBase;
  if (off(P.wallBounce)) return 'neutral';
  return h < P.bounceLow ? 'mini' : h <= P.bounceHigh ? 'green' : 'neutral';
};

function canClimb(ctx, n, pos) {
  const { s, P, forward } = ctx;
  if (off(P.climb) || s.ducked || Math.abs(n[1]) > WALL_NORMAL || -dot(forward, n) < FACING) return false;
  if (pos[1] > s.climbBase + P.climbCutoff) return false;
  if (keepsRunning(ctx, n) && canWallRun(ctx, n, pos)) return false;
  return !(s.lastClimb && dot(s.lastClimb.normal, n) > REGRAB && pos[1] >= s.lastClimb.y) && wideEnough(ctx, n, pos);
}

function tryClimb(ctx, n) {
  const { s, P, emit } = ctx;
  if (s.grapple || !canClimb(ctx, n, s.pos)) return false;
  s.vel = clip(s.vel, n);
  s.climb = { normal: n, startTick: s.tick, y: s.pos[1] };
  s.lastClimb = { normal: n, y: s.pos[1] };
  s.airJumps = P.airJumps;
  emit('climb');
  return true;
}

function leaveClimb({ s, P, emit }, reason, penalties = 1) {
  s.climb = null;
  s.fatigued = false;
  s.climbBase -= P.climbPenalty * penalties;
  emit('climb end', { reason });
}

const approach = (v, to, by) => (v < to ? Math.min(to, v + by) : Math.max(to, v - by));

function climbMove(ctx) {
  const { s, input, P, forward, right, wish, crouchPressed } = ctx;
  const n = s.climb.normal, g = GRAVITY * P.gravityScale;
  const drop = (reason) => { leaveClimb(ctx, reason); slideMove(ctx); };
  if (crouchPressed) return drop('crouch');
  if (input.forward < -0.3) return drop('back');
  if (-dot(forward, n) < FACING) {
    s.climb = null;
    s.climbBase -= P.climbPenalty;
    if (!tryWallRun(ctx, n)) slideMove(ctx); // turned along the wall: run it if that's allowed
    return;
  }

  const side = norm(flat(sub(right, scale(n, dot(right, n)))));
  const into = -dot(wish, n), by = P.climbAccel * TICK;
  const rising = input.forward > 0.1, sideways = !rising && Math.abs(input.side) > 0.1;
  let across = dot(s.vel, side), up = s.vel[1];
  if (rising || sideways) {
    const target = input.side * (rising ? P.climbSideUp : P.climbSide);
    // Speed you brought with you along the wall is kept, not clipped.
    if (Math.abs(across) < Math.abs(target) || across * target < 0) across = approach(across, target, by);
  }
  if (rising && into > 0) {
    const target = P.climbSpeed * Math.min(1, input.forward);
    up = up < target ? Math.min(target, up + by) : Math.max(target, up - g * TICK);
  } else if (rising) up = approach(up, -P.climbSpeed, by);
  else if (sideways && into > -0.02) up = up > 0 ? Math.max(0, up - g * TICK) : Math.min(0, up + by);
  else up -= g * P.climbSlip * TICK;
  s.vel = add(scale(side, across), [0, up, 0]);

  if (tryMantle(ctx, n)) return;
  let floor = false;
  slideMove(ctx, (hit) => { floor ||= hit[1] >= GROUND_NORMAL; return false; });
  if (floor) { s.climb = null; return; }

  const y = s.pos[1];
  if (up > 0 && (y > s.climb.y + P.climbReach || y > s.climbBase + P.climbCutoff)) {
    leaveClimb(ctx, 'top');
    s.vel[1] = Math.max(s.vel[1], Math.sqrt(2 * P.climbEndBoost * g));
    return;
  }
  if ((s.tick - s.climb.startTick) * TICK > P.climbHang && s.vel[1] < 10) return leaveClimb(ctx, 'time');
  const t = trace(ctx, s.pos, add(s.pos, n, -P.wallStickDist));
  if (t.normal && dot(t.normal, n) > REGRAB) { s.pos = t.end; s.climb.normal = t.normal; }
  else { s.climb = null; ctx.emit('climb end', { reason: 'ran out' }); }
}

function climbJump(ctx) {
  const { s, P, wish, emit, crouchPressed } = ctx;
  const n = s.climb.normal, g = GRAVITY * P.gravityScale, zone = climbZone(s, P);
  const h = s.pos[1] - s.climbBase, kick = zone === 'mini' && crouchPressed;
  const rise = zone === 'mini' ? P.bounceMiniRise : zone === 'green' ? remap(h, P.bounceLow, P.bounceHigh, P.bounceRise, P.bounceRiseTop) : 0;
  let out = zone === 'mini' && !kick ? P.bounceMiniOut : P.bounceOut;
  out *= 1 - 0.9 * Math.max(0, -dot(wish, n)); // still holding toward the wall: you go up, not away
  const along = sub(wish, scale(n, dot(wish, n)));
  s.vel = add(add(s.vel, n, out - dot(s.vel, n)), along, P.bounceInput);
  if (rise) s.vel[1] = Math.max(s.vel[1], Math.sqrt(2 * rise * g)); // neutral zone keeps whatever you had
  s.climb = null;
  s.climbBase -= P.climbPenalty * (zone === 'mini' && !kick ? 1 : 2);
  tookOff(s);
  s.fatigued = true;
  emit(zone === 'green' ? 'wall bounce' : zone === 'mini' ? 'mini-bounce' : 'wall push', { rise, height: h, kick });
}

// ---------------------------------------------------------------- mantle and superglide

function tryMantle(ctx, n) {
  const { s, P, wish, forward, world, emit } = ctx;
  if (off(P.mantle) || Math.abs(n[1]) > WALL_NORMAL || dot(wish, n) > -0.5 || dot(forward, n) > -0.5) return false;
  const hull = maxs(s);
  const over = add(add(s.pos, n, -20), [0, P.mantleReach, 0]);
  const rise = world.trace(s.pos, add(s.pos, [0, P.mantleReach, 0]), MIN, hull);
  if (rise.fraction < 1 || world.trace(over, over, MIN, hull).startSolid) return false;
  const top = world.trace(over, add(over, [0, -P.mantleReach, 0]), MIN, hull);
  if (!top.normal || top.normal[1] < GROUND_NORMAL) return false;
  s.mantle = { from: [...s.pos], to: top.end, t: 0, exit: scale(n, -Math.min(P.sprintSpeed, Math.max(P.walkSpeed, len2(s.vel)))) };
  s.wall = null; s.climb = null; s.jumpBuffer = 0; // a press saved for the landing isn't one for the ledge
  emit('mantle');
  return true;
}

function mantleMove(ctx) {
  const { s, input, P, crouchPressed, emit } = ctx;
  const m = s.mantle;
  const miss = (why) => { emit('superglide miss', { why }); m.told = true; };
  const inWindow = m.t >= 0.5 && (1 - m.t) * P.mantleTime <= P.glideWindow + 1e-6;
  if (!off(P.superglide)) {
    if (input.jumpPressed && m.jumpTick == null) {
      if (!inWindow) miss('jumped too early in the mantle');
      else {
        m.jumpTick = s.tick;
        if (crouchPressed) miss('jump and crouch on the same tick');
      }
    } else if (crouchPressed && !m.told) {
      if (m.jumpTick == null) { if (inWindow) miss('crouched before jumping'); }
      else return superglide(ctx, s.tick - m.jumpTick);
    }
  } else if (input.jumpPressed && inWindow) m.jumpTick = s.tick;

  if (m.jumpTick != null && (m.told || off(P.superglide) || s.tick - m.jumpTick >= P.glideGap)) { // no superglide: boost, or a plain jump off the ledge
    s.glideJumpTick = m.told ? -1e6 : m.jumpTick;
    if (!off(P.mantleJump)) {
      if (!off(P.mantleBoost)) return mantleBoost(ctx);
      s.pos = [...m.to]; s.climbBase = m.to[1]; s.vel = m.exit; s.mantle = null; s.landTick = -1e6; s.fatigued = false;
      s.airJumps = P.airJumps;
      groundJump(ctx);
      return;
    }
    m.jumpTick = null; m.told = true; // the press does nothing: finish the mantle
  }

  m.t = Math.min(1, m.t + TICK / P.mantleTime);
  const up = Math.min(1, m.t / 0.5), across = clamp((m.t - 0.5) / 0.5, 0, 1); // rise first, then over
  s.pos = [lerp(m.from[0], m.to[0], across), lerp(m.from[1], m.to[1], up), lerp(m.from[2], m.to[2], across)];
  s.vel = [0, 0, 0];
  if (m.t === 1 && m.jumpTick == null) {
    s.vel = m.exit; s.mantle = null; s.grounded = true;
    s.airJumps = P.airJumps; s.lastWall = null; s.lastClimb = null; s.landTick = -1e6; s.fatigued = false;
  }
}

/** The one-press way off a ledge. Doesn't touch the slide boost's cooldown, but there's no lurching until the next jump. */
function mantleBoost({ s, input, P, wish, emit }) {
  const exit = s.mantle.exit, dir = len(wish) ? wish : norm(exit);
  const speed = Math.max(P.mantleBoostSpeed, input.sprint || P.autoSprint ? P.sprintSpeed : P.walkSpeed, len2(exit));
  s.pos = [...s.mantle.to]; s.climbBase = s.pos[1]; // the ledge was footing
  s.mantle = null;
  s.vel = [dir[0] * speed, Math.sqrt(2 * P.mantleBoostHeight * GRAVITY), dir[2] * speed];
  s.airJumps = P.airJumps; s.lastWall = null; s.lastClimb = null; s.fatigued = !!P.jumpFatigue;
  tookOff(s);
  s.jumpTick = -1e6;
  emit('mantle boost');
}

/** Slide boost and jump in one instant, with no ground friction in between. That is the whole trick. */
function superglide({ s, input, P, wish, emit, ticks }, gap) {
  const exit = s.mantle.exit, dir = len(wish) ? wish : norm(exit);
  const base = input.sprint || P.autoSprint ? Math.max(P.sprintSpeed, len2(exit)) : P.walkSpeed;
  const speed = Math.max(base, Math.min(P.slideBoostCap, base + P.slideBoost));
  s.pos = [...s.mantle.to]; s.climbBase = s.pos[1];
  s.mantle = null;
  s.vel = [dir[0] * speed, Math.sqrt(2 * P.jumpHeight * GRAVITY), dir[2] * speed];
  s.ducked = true;
  s.airJumps = P.airJumps; s.lastWall = null; s.lastClimb = null; s.fatigued = false;
  s.slideReadyTick = s.tick + ticks(P.slideCooldown);
  tookOff(s);
  emit('superglide', { gap });
}

// ---------------------------------------------------------------- grapple

const pullRamp = (s, P) => clamp((s.tick - s.grapple.attachTick) * TICK / P.grappleRampTime, 0, 1);
const chest = (s) => add(s.pos, [0, PULL_HEIGHT, 0]);

/** Where the hook would land from here, or null if out of range. */
export function aimGrapple(s, yaw, pitch, P, world) {
  if (off(P.grapple)) return null;
  const eye = add(s.pos, [0, eyeHeight(s), 0]);
  const t = world.trace(eye, add(eye, forwardVec(yaw, pitch), P.grappleRange));
  return t.normal ? t.end : null;
}

function endGrapple({ s, P, ticks }) {
  const g = s.grapple;
  if (g.attachTick != null) {
    s.climbBase = s.pos[1]; s.lastClimb = null;
    // Forward speed is yours to run off or slide with. Only part of the climb it added stays.
    s.launch = Math.max(0, s.vel[1] - g.entryRise) * (1 - P.grappleLaunch);
  }
  s.grapple = null;
  s.grappleReadyTick = s.tick + ticks(P.grappleCooldown);
}

function letGo(ctx) {
  const hooked = ctx.s.grapple.attachTick != null;
  endGrapple(ctx);
  if (hooked) ctx.emit('release');
}

function grappleInput(ctx) {
  const { s, input, P, world, emit, ticks } = ctx;
  if (off(P.grapple)) { if (s.grapple) letGo(ctx); return; }
  if (input.grapplePressed) {
    if (s.grapple) return letGo(ctx);
    if (s.tick < s.grappleReadyTick) return;
    const point = aimGrapple(s, input.yaw, input.pitch, P, world);
    if (!point) { emit('grapple miss'); return; }
    s.grapple = { point, startTick: s.tick, travel: ticks(len(sub(point, s.pos)) / P.grappleHookSpeed), attachTick: null, entryRise: 0, rope: 0, closing: false, reeled: false, slowTicks: 0, blockedTicks: 0 };
  }
  const g = s.grapple;
  if (g && g.attachTick == null && s.tick - g.startTick >= g.travel) {
    g.attachTick = s.tick;
    g.baseSpeed = Math.max(0, dot(s.vel, norm(sub(g.point, chest(s)))));
    g.entryRise = Math.max(0, s.vel[1]);
    g.rope = len(sub(g.point, chest(s))) - P.grappleTug;
    s.wall = s.climb = null;
    if (s.grounded) { s.vel[1] = Math.max(s.vel[1], 180); s.grounded = false; s.sliding = false; }
    s.airJumps = P.airJumps;
    s.wallLift = true;
    emit('grapple');
  }
}

function grappleMove(ctx) {
  const { s, input, P, world, wish, wishAmount, emit } = ctx;
  const g = s.grapple, to = sub(g.point, chest(s)), dist = len(to), dir = norm(to);
  const along = dot(s.vel, dir), target = g.baseSpeed + lerp(P.grappleRampMin, P.grapplePull, pullRamp(s, P));

  // Pull only touches speed toward the hook. Sideways momentum survives, which is where swings come from.
  if (P.grappleSpring > 0) {
    // A rope on a winch. It pulls only when stretched, harder the further it stretches; when you outrun it, it hangs slack.
    // Past the pull limit it slips, so a long stretch can't build up a catapult.
    g.rope = Math.max(0, g.rope - target * TICK, dist - P.grapplePullAccel / P.grappleSpring);
    const stretch = dist - g.rope;
    if (stretch > 0) s.vel = add(s.vel, dir, clamp(stretch * P.grappleSpring + (target - along) * P.grappleDamp, 0, P.grapplePullAccel) * TICK);
  } else if (along < target) s.vel = add(s.vel, dir, Math.min(target - along, P.grapplePullAccel * TICK));
  if (len(wish)) {
    const look = norm(add(scale(forwardVec(input.yaw, input.pitch), input.forward), rightVec(input.yaw), input.side));
    s.vel = accelAlong(s.vel, look, P.grappleAirSpeed * wishAmount, P.grappleAirAccel);
  } else {
    const keep = scale(dir, dot(s.vel, dir)), sideways = sub(s.vel, keep), l = len(sideways);
    if (l) s.vel = add(keep, sideways, Math.max(0, l - P.grappleDecel * TICK) / l);
  }

  let against = false; // pressed on the wall the hook is in
  slideMove(ctx, (n) => { against ||= Math.abs(n[1]) < 0.3 && Math.abs(dot(sub(g.point, chest(s)), n)) < 40; });

  const now = sub(g.point, chest(s)), nowDist = len(now);
  // The wall can keep you from ever reaching the hook. Once you slide past it, let go, or the rope hauls you back the way you came.
  const closing = dot(s.vel, norm([now[0], 0, now[2]]));
  if (closing > 100) g.closing = true;
  // The same goes for being pulled up over the top of it.
  const toward = dot(s.vel, norm(now));
  if (toward > 100) g.reeled = true;
  const over = g.reeled && now[1] < 0 && s.vel[1] > 0 && toward < -100;
  const passed = against && toward < 0 && (over || (g.closing && closing < -100));
  const from = add(s.pos, [0, eyeHeight(s), 0]);
  const los = world.trace(from, add(from, sub(g.point, from), 0.95));
  g.blockedTicks = los.fraction < 1 ? g.blockedTicks + 1 : 0;
  g.slowTicks = len(s.vel) < 250 ? g.slowTicks + 1 : 0;
  const arrived = nowDist < P.grappleDetach;
  if (arrived) {
    const speed = len(s.vel);
    const kept = Math.max(Math.min(speed, P.grappleLossFloor), speed - P.grappleLoss);
    if (speed) s.vel = scale(s.vel, kept / speed);
    s.vel[1] = Math.max(s.vel[1], Math.min(s.vel[1] + P.grappleDetachUp, P.grappleDetachUp));
  }
  if (arrived || passed || toward < -500 || g.slowTicks * TICK > 1.5 || g.blockedTicks > 12 || nowDist > P.grappleRange * 1.3) {
    endGrapple(ctx);
    emit('grapple end', { reason: arrived ? 'arrived' : passed ? 'passed' : 'broke' });
  }
}
