// The ghost of your best lap: a runner made of light, doing what you did. Pure geometry: adds triangles to a flat
// [x, y, z, r, g, b, ...] list. It can't be touched, and it never touches the movement.
import { DOING } from './records.js';
import { add, cross, len, norm, scale, sub } from './world.js';

const CORE = [0.9, 0.82, 1], EDGE = [0.5, 0.22, 1], ROPE = [0.75, 0.5, 1];
const NEAR = 60, CLEAR = 240; // closer than NEAR it's gone, further than CLEAR it's all there, so it's never in your way
const TRAIL = 14;             // pieces of trail, one per saved position

const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);

// Joints as [right, up, forward], from the feet, for someone 72 tall. The first two are the hips and the neck.
const JOINTS = ['hips', 'neck', 'head', 'elbowL', 'handL', 'elbowR', 'handR', 'kneeL', 'footL', 'kneeR', 'footR'];
const LIMBS = [['hips', 'neck', 7, 10], ['neck', 'elbowL', 4, 3], ['elbowL', 'handL', 3, 2], ['neck', 'elbowR', 4, 3], ['elbowR', 'handR', 3, 2],
  ['hips', 'kneeL', 5.5, 4], ['kneeL', 'footL', 4, 2], ['hips', 'kneeR', 5.5, 4], ['kneeR', 'footR', 4, 2]];

/** One leg or arm of a run: k swings from -1 (behind) to 1 (in front). */
const leg = (x, k, lift) => [[x, 21 + 5 * Math.max(0, k), 4 + 13 * k], [x, 4 + 13 * Math.max(0, lift), -5 + 20 * k - 9 * Math.max(0, lift)]];
const arm = (x, k) => [[x * 1.25, 43, -3 + 10 * k], [x, 42 + 9 * Math.max(0, k), 8 + 15 * k]];

function pose(doing, phase) {
  const k = Math.sin(phase), up = Math.cos(phase);
  const of = (hips, neck, head, aL, aR, lL, lR) => [hips, neck, head, ...aL, ...aR, ...lL, ...lR];
  const run = () => of([0, 38, 0], [0, 58, 8], [0, 68, 12], arm(-12, -k), arm(12, k), leg(-5, k, up), leg(5, -k, -up));
  switch (doing) {
    case DOING.air: return of([0, 42, 0], [0, 61, 6], [0, 71, 10], [[-19, 60, 0], [-27, 69, 8]], [[19, 58, -4], [27, 64, -12]], [[-6, 36, 17], [-6, 18, 12]], [[6, 26, -8], [6, 17, -24]]);
    case DOING.slide: return of([0, 11, -4], [0, 29, -19], [0, 40, -20], [[-14, 21, -28], [-17, 5, -33]], [[13, 30, -6], [12, 34, 8]], [[-5, 19, 14], [-5, 5, 32]], [[6, 10, 15], [6, 4, 42]]);
    case DOING.climb: return of([0, 36, 0], [0, 56, 3], [0, 66, 4], [[-12, 62 + 8 * k, 10], [-10, 74 + 14 * k, 15]], [[12, 62 - 8 * k, 10], [10, 74 - 14 * k, 15]], [[-6, 26 + 8 * k, 13], [-6, 10 + 10 * k, 12]], [[6, 26 - 8 * k, 13], [6, 10 - 10 * k, 12]]);
    case DOING.rope: return of([0, 38, -8], [2, 58, 2], [0, 68, 5], [[-15, 50, -4], [-20, 40, -14]], [[9, 70, 10], [10, 84, 19]], [[-5, 26, -14], [-5, 14, -27]], [[5, 32, 4], [5, 15, -8]]);
    case DOING.wallLeft: case DOING.wallRight: { // feet to the wall, body away from it, a hand along it
      const side = doing === DOING.wallLeft ? -1 : 1, body = run(), lean = ([x, y, z]) => [x - side * (y - 20) * 0.42 + side * 6, y * 0.95, z];
      const out = body.map(lean), hand = side < 0 ? 3 : 5;
      out[hand] = [side * 4, 52, 6]; out[hand + 1] = [side * 15, 58, 12];
      return out;
    }
    default: return run();
  }
}

/** A tapered four-sided bar, lit differently on each side so it has a shape. */
function limb(out, a, b, from, to, colors) {
  const d = norm(sub(b, a)), s = norm(cross(d, Math.abs(d[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0])), t = cross(s, d);
  const ring = (at, w) => [add(at, s, w), add(at, t, w), add(at, s, -w), add(at, t, -w)], p = ring(a, from), q = ring(b, to);
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4, c = colors[i % 2];
    for (const v of [p[i], p[j], q[j], p[i], q[j], q[i]]) out.push(...v, ...c);
  }
}

/** then: what ghostAt() gives. eye: where you look from. still: true leaves out the trail. */
export function ghostMesh(out, then, eye, still = false) {
  const { pos, yaw, doing, stride, hook } = then, away = len(sub(add(pos, [0, 36, 0]), eye));
  const show = Math.max(0, Math.min(1, (away - NEAR) / (CLEAR - NEAR)));
  if (!show) return;
  const f = [-Math.sin(yaw), 0, -Math.cos(yaw)], r = [Math.cos(yaw), 0, -Math.sin(yaw)];
  const joints = JOINTS.map(() => [0, 0, 0]);
  for (const [what, share] of doing) pose(what, stride).forEach((p, i) => { joints[i] = add(joints[i], p, share); });
  const at = Object.fromEntries(JOINTS.map((name, i) => [name, add(add(add(pos, r, joints[i][0]), [0, 1, 0], joints[i][1]), f, joints[i][2])]));
  // Fading is getting thinner and dimmer: nothing here is see-through.
  const thin = 0.25 + 0.75 * show, colors = [mix(EDGE, CORE, 0.75), EDGE].map((c) => scale(c, 0.35 + 0.65 * show));
  for (const [a, b, from, to] of LIMBS) limb(out, at[a], at[b], from * thin / 2, to * thin / 2, colors);
  const top = add(at.head, [0, 5 * thin, 0]), chin = add(at.head, [0, -6 * thin, 0]);
  limb(out, chin, at.head, 1.5 * thin, 5 * thin, colors); limb(out, at.head, top, 5 * thin, 2 * thin, colors);
  if (hook) limb(out, at.handR, hook, 0.8 * thin, 1.6, [ROPE, scale(ROPE, 0.6)]);
  if (still) return;
  // Two streaks of light, from the shoulders and the heels, that narrow to nothing.
  for (const [up, side] of [[56, 0], [6, 0]]) then.trail.slice(0, TRAIL).forEach((p, i, all) => {
    const q = i ? all[i - 1] : pos, wide = (n) => 2 * thin * (1 - n / all.length);
    if (len(sub(p, q)) > 200 || len(sub(p, q)) < 0.5 || len(sub(add(p, [0, up, 0]), eye)) < NEAR) return;
    limb(out, add(q, [side, up, 0]), add(p, [side, up, 0]), wide(i), wide(i + 1), [scale(EDGE, 0.9), scale(EDGE, 0.5)]);
  });
}
