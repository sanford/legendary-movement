// The grapple's looks: a claw that flies out on a loose cable, bites, snaps taut, reels you in and whips back.
// Pure geometry: returns triangles as a flat [x, y, z, r, g, b, ...] list. It never touches the movement.
import { TICK } from './params.js';
import { add, cross, len, norm, scale, sub } from './world.js';

const FLY_COILS = 26;   // how wide the loose coils swing on the way out
const TWIST = 15;       // length of one turn of the two strands
export const WHIP = 0.28; // seconds the cable takes to come back

const LOOKS = {
  neon: { strands: [[1, 0.55, 0.1], [0.95, 0.9, 0.8]], claw: [1, 0.78, 0.45], light: [1, 1, 0.85] },
  day: { strands: [[0.72, 0.34, 0.08], [0.22, 0.2, 0.2]], claw: [0.2, 0.22, 0.25], light: [1, 0.72, 0.2] },
};

/** Two directions at right angles to d, and to each other. */
function frame(d) {
  const a = norm(cross(d, Math.abs(d[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0]));
  return [a, cross(a, d)];
}

/**
 * hand: where the cable leaves you. point: what it's going for. age: seconds since firing. fly: seconds the claw takes
 * to get there. held: seconds since it bit, or null. back: seconds since letting go, or null; reach: how far out it was then, 0 to 1.
 * pull: 0 to 1, how hard it's pulling. slack: inches of rope hanging loose. still: true leaves out the wobble and the running lights.
 */
export function ropeMesh({ eye, hand, point, age, fly, held = null, back = null, reach = 1, pull = 0, slack = 0, still = false, look = 'neon' }) {
  const out = [], { strands, claw, light } = LOOKS[look];
  const tri = (a, b, c, color) => out.push(...a, ...color, ...b, ...color, ...c, ...color);
  const whole = sub(point, hand), d = norm(whole);
  const out01 = back !== null ? reach * Math.max(0, 1 - back / WHIP) ** 1.6 : held !== null ? 1 : Math.min(1, age / Math.max(fly, TICK));
  const tip = add(hand, whole, out01), length = len(whole) * out01;
  if (length < 4) return out;
  const [u, v] = frame(d);

  // Loose while it flies, a quick hum when it bites, slack again on the way back.
  // Loose rope hangs in a curve: a droop of about sqrt(3/8 * span * slack).
  let coil = 0, hum = 0, sag = held === null ? 0 : Math.min(length * 0.3, Math.sqrt(0.375 * length * Math.max(0, slack - 2)));
  if (!still) {
    if (back !== null) { coil = 0.5 * FLY_COILS * Math.min(1, back / 0.08); sag = length * 0.1; }
    else if (held === null) coil = FLY_COILS * (1 - 0.45 * out01);
    else { coil = FLY_COILS * 0.55 * Math.exp(-held * 22); hum = 7 * Math.exp(-held * 7) * Math.cos(held * 75); }
  }
  const at = (t) => { // t: 0 at the hand, 1 at the claw
    const loose = Math.sin(Math.PI * Math.min(1, t * 1.02)) , turn = t * length / 85 * 2 * Math.PI - age * 26;
    let p = add(hand, sub(tip, hand), t);
    p = add(add(p, u, Math.cos(turn) * coil * loose), v, Math.sin(turn) * coil * loose);
    p = add(p, u, hum * Math.sin(Math.PI * 3 * t));
    return [p[0], p[1] - sag * loose, p[2]];
  };

  // More pieces near your hand, where you'd see the corners, and thinner there so it doesn't fill the view.
  // Two twisted strands, so it reads as a cable from any distance. The twist is fixed to the claw, so it visibly reels in.
  const n = Math.min(280, Math.max(24, Math.ceil(length / 3))), ends = [[], []];
  for (let i = 0; i <= n; i++) {
    const t = (i / n) ** 1.5, p = at(t), view = sub(eye, p), far = len(view);
    const along = norm(sub(at(Math.min(1, t + 0.002)), at(Math.max(0, t - 0.002)))), side = norm(cross(along, view)), near = norm(view);
    const thick = Math.max(Math.min(1.3, 0.12 + far * 0.008), far * 0.0021), phase = (1 - t) * length / TWIST * 2 * Math.PI;
    // Lights run from the claw to your hand while it pulls.
    const bead = held === null || still ? 0 : Math.max(0, 1 - Math.abs((((1 - t) * length - held * (500 + 700 * pull)) % 130 + 130) % 130 - 12) / 12);
    for (const k of [0, 1]) {
      const q = phase + k * Math.PI, c = add(add(p, side, Math.sin(q) * thick * 0.75), near, Math.cos(q) * thick * 0.6);
      const shade = 0.62 + 0.38 * Math.cos(q), w = thick * (0.7 + bead * 0.9);
      ends[k].push({ a: add(c, side, w), b: add(c, side, -w), color: strands[k].map((x, j) => x * shade * (1 - bead) + light[j] * bead) });
    }
  }
  for (const strip of ends) for (let i = 1; i < strip.length; i++) {
    const { a, b, color } = strip[i - 1], e = strip[i];
    tri(a, b, e.a, color); tri(b, e.b, e.a, color);
  }

  // The claw: three hooked fingers, open in flight, dug in once it bites.
  const size = Math.max(1, len(sub(eye, tip)) / 230), bite = held === null ? 0 : Math.min(1, held / 0.07);
  const spin = still ? 0 : (held === null ? age : fly) * 14, seat = add(tip, d, held === null ? 0 : -9 * size);
  for (let i = 0; i < 3; i++) {
    const a = spin + i * 2 * Math.PI / 3, r = add(scale(u, Math.cos(a)), v, Math.sin(a)), s = cross(d, r);
    const pt = (forward, outward, across) => add(add(add(seat, d, forward * size), r, outward * size), s, across * size);
    const wide = 9 + 3 * bite, dim = claw.map((x) => x * 0.6);
    const joint = [pt(-6, 0.5, 1.8), pt(-6, 0.5, -1.8)], elbow = [pt(1, wide, 1.8), pt(1, wide, -1.8)], nail = pt(12, wide - 5 + 4 * bite, 0), inner = pt(0, wide - 4, 0);
    tri(joint[0], joint[1], elbow[0], claw); tri(joint[1], elbow[1], elbow[0], claw);
    tri(elbow[0], elbow[1], nail, claw);
    for (const e of elbow) { tri(e, nail, inner, dim); tri(e, inner, pt(-6, 0.5, 0), dim); }
  }

  // The bite: a ring that opens on the surface, and sparks thrown back toward you.
  if (held !== null && held < 0.35 && back === null) {
    const k = held / 0.35, fade = (1 - k) ** 1.5, ring = (8 + 46 * Math.sqrt(k)) * size, color = light.map((x) => x * (0.25 + 0.75 * fade)), base = add(point, d, -9 * size);
    const spot = (a, r) => add(add(base, u, Math.cos(a) * r), v, Math.sin(a) * r);
    for (let i = 0; i < 24; i++) {
      const a = i / 24 * 2 * Math.PI, b = (i + 1) / 24 * 2 * Math.PI, r = ring - 5 * size * fade;
      tri(spot(a, ring), spot(b, ring), spot(b, r), color); tri(spot(a, ring), spot(b, r), spot(a, r), color);
    }
    if (!still) for (let i = 0; i < 11; i++) {
      const a = i * 2.4, r = add(scale(u, Math.cos(a)), v, Math.sin(a)), go = norm(add(r, d, -0.35 - 0.5 * ((i * 0.37) % 1)));
      const speed = (90 + 25 * (i % 4)) * size, head = add(add(base, go, speed * k), [0, -1, 0], 60 * k * k * size), tail = add(head, go, -24 * size * fade), w = scale(cross(go, d), 2.4 * size * fade);
      tri(add(tail, w, -1), add(tail, w), head, color);
    }
  }
  return out;
}
