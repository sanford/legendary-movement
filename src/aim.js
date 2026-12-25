// Course grapple targets forgive a near miss.
import { aimGrapple, eyeHeight, forwardVec } from './movement.js';
import { add, dot, sub } from './world.js';

const CONE = Math.cos(12 * Math.PI / 180);

/** The look angles that hit this target, if you're aiming within 12° of it, it's in range and nothing is in the way. */
export function targetAim(s, at, yaw, pitch, P, world) {
  const d = sub(at, add(s.pos, [0, eyeHeight(s), 0])), l = Math.hypot(...d), near = dot(d, forwardVec(yaw, pitch)) / l;
  if (l > P.grappleRange || near < CONE) return null;
  const aim = { yaw: Math.atan2(-d[0], -d[2]), pitch: Math.asin(d[1] / l) }, hit = aimGrapple(s, aim.yaw, aim.pitch, P, world);
  return hit && Math.hypot(...sub(hit, at)) < 60 ? { ...aim, near } : null;
}

/** The angles for whichever target you're aiming closest to, or null. */
export function pickTarget(s, targets, yaw, pitch, P, world) {
  const best = targets.map((at) => targetAim(s, at, yaw, pitch, P, world)).filter(Boolean).sort((a, b) => b.near - a.near)[0];
  return best ? { yaw: best.yaw, pitch: best.pitch } : null;
}

const WAIT = 20; // ticks an early press stays good for, a third of a second

/** Bends a grapple press toward the target you meant. Press a little too far away and it fires once the target is in reach. */
export class GrappleAssist {
  left = 0;

  /** Call every tick with the input about to be used. Changes it in place. */
  apply(s, now, targets, P, world) {
    if (this.left > 0) this.left--;
    if (s.grapple || s.grounded && !now.grapplePressed) { this.left = 0; return; }
    if (!now.grapplePressed && !this.left) return;
    const hit = pickTarget(s, targets, now.yaw, now.pitch, P, world);
    if (hit) { Object.assign(now, hit, { grapplePressed: true }); this.left = 0; return; }
    if (!now.grapplePressed || aimGrapple(s, now.yaw, now.pitch, P, world)) return;
    if (pickTarget(s, targets, now.yaw, now.pitch, { ...P, grappleRange: P.grappleRange + 150 }, world)) { this.left = WAIT; now.grapplePressed = false; }
  }
}
