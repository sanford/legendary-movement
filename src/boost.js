// The light a Mantle Boost leaves behind: a ring where you left the ledge, two ribbons after you, and streaks you fly past.
// A superglide leaves nothing, so you can tell them apart. Pure function, for the game and the README clip alike.
import { add, cross, norm, scale } from './world.js';

export const FLARE = 1.1; // seconds until all of it has faded
const LIFE = 0.8;         // seconds each piece of ribbon lasts
const HOT = [0.85, 1, 0.55], COOL = [0.2, 0.9, 0.45];

/** Triangles, [x, y, z, r, g, b] a corner. path: feet positions, one a tick since the launch. vel: at the launch. still: no moving parts. fade: the colour it fades to. */
export function boostMesh({ path, vel, age, still = false, fade = [0, 0, 0] }) {
  const out = [];
  if (age < 0 || age > FLARE || !path.length) return out;
  const dir = norm(vel), side = norm([-dir[2], 0, dir[0]]), rise = cross(side, dir), from = add(path[0], [0, 36, 0]);
  const quad = (a, b, c, d, color) => { for (const p of [a, b, c, a, c, d]) out.push(...p, ...color); };
  const glow = (k, hot = 0) => COOL.map((v, i) => fade[i] + (v + (HOT[i] - v) * hot - fade[i]) * k);

  const now = path.length - 1, step = 2;
  for (let i = step; i <= now; i += step) {
    const old = (now - i) / 60 + Math.max(0, age - now / 60), k = 1 - old / LIFE; // still fades once you've landed
    if (k <= 0) continue;
    for (const s of [-1, 1]) {
      const a = add(add(path[i - step], side, s * 11), [0, 14, 0]), b = add(add(path[i], side, s * 11), [0, 14, 0]), tall = [0, 10 * k, 0];
      quad(a, b, add(b, tall), add(a, tall), glow(k, k * k));
    }
  }

  const ring = 1 - age / 0.4;
  if (ring > 0 && !still) {
    const r = 20 + 75 * (1 - ring * ring), spot = (i, w) => { const a = i / 24 * 2 * Math.PI; return add(add(from, side, Math.cos(a) * (r - w)), rise, Math.sin(a) * (r - w)); };
    for (let i = 0; i < 24; i++) quad(spot(i, 0), spot(i + 1, 0), spot(i + 1, 7 * ring), spot(i, 7 * ring), glow(ring, ring));
  }

  const rush = 1 - age / 0.55;
  if (rush > 0 && !still) for (let i = 0; i < 14; i++) {
    const a = i * 2.4, r = 70 + 14 * (i % 3), at = add(add(add(from, dir, 150 + i * 26), side, Math.cos(a) * r), rise, Math.sin(a) * r);
    const thick = scale(norm(cross(dir, add(scale(side, Math.cos(a)), rise, Math.sin(a)))), 0.8 * rush);
    quad(add(at, thick, -1), add(at, thick, 1), add(add(at, dir, 70), thick, 1), add(add(at, dir, 70), thick, -1), glow(0.7 * rush, 0.5));
  }
  return out;
}
