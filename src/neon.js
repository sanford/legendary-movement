// Things drawn in light on the speed course: signs, the timer panel, pads, rings and the ghost.
// Pure geometry: each adds triangles to a flat [x, y, z, r, g, b, ...] list. None of it can be touched.
import { add, cross, norm, sub } from './world.js';

// Letters as strokes on a grid 4 wide and 6 tall: each pair of digits is a point, spaces lift the pen.
const FONT = {
  A: '00064640 0343', B: '00063645443303 3342413000', C: '46060040', D: '00063645413000', E: '46060040 0333', F: '460600 0333', G: '460600404323', H: '0006 4046 0343', I: '0040 0646 2026',
  K: '0006 460340', L: '060040', M: '0006234640', N: '00064046', O: '0006464000', P: '0006464303', R: '0006464303 2340', S: '460603434000', T: '0646 2620', U: '06004046', V: '062046', W: '0600234046', X: '0046 0640', Y: '0623 4623 2320', J: '46400002', Q: '0006464000 2240', Z: '06460040',
  0: '0006464000', 1: '152620 1030', 2: '064643030040', 3: '06464000 0343', 4: '060343 4640', 5: '460603434000', 6: '460600404303', 7: '064620', 8: '0006464000 0343', 9: '430306464000',
  '.': '2021', ':': '2122 2425', '-': '1333', '+': '1333 2224', '/': '0046',
};
const strokes = Object.fromEntries(Object.entries(FONT).map(([k, v]) => [k, v.split(' ').map((s) => s.match(/../g).map(([x, y]) => [+x, +y]))]));

const quad = (out, a, b, c, d, color) => { for (const p of [a, b, c, a, c, d]) out.push(...p, ...color); };
const UP = [0, 1, 0];

/** A glowing bar from a to b, flat to someone looking along `view`. */
function bar(out, a, b, width, view, color) {
  const d = norm(sub(b, a)), side = norm(cross(d, view)), w = width / 2, a1 = add(a, d, -w), b1 = add(b, d, w); // ends overlap, so corners close
  quad(out, add(a1, side, w), add(b1, side, w), add(b1, side, -w), add(a1, side, -w), color);
}

/** Text centred on `at`, `size` tall, read by someone looking the way `yaw` points. Each letter is as wide as the next, so digits don't jitter. */
export function text(out, string, at, yaw, size, color, align = 0.5) {
  const right = [Math.cos(yaw), 0, -Math.sin(yaw)], view = [-Math.sin(yaw), 0, -Math.cos(yaw)], u = size / 6, pitch = 6 * u, chars = String(string).toUpperCase();
  const x0 = -(chars.length * pitch - 2 * u) * align;
  [...chars].forEach((ch, i) => {
    for (const s of strokes[ch] ?? []) for (let k = 1; k < s.length; k++) {
      const p = ([x, y]) => add(add(at, right, x0 + i * pitch + x * u), UP, (y - 3) * u);
      bar(out, p(s[k - 1]), p(s[k]), u * 0.62, view, color);
    }
  });
}

/** The floating panel over the start line. rows: [{ text, size, color }], top to bottom. at: its middle. */
export function panel(out, { at, yaw, width, height, rows, color }) {
  const right = [Math.cos(yaw), 0, -Math.sin(yaw)], view = [-Math.sin(yaw), 0, -Math.cos(yaw)];
  const p = (x, y, back = 0) => add(add(add(at, right, x * width / 2), UP, y * height / 2), view, back);
  quad(out, p(-1, -1, 3), p(1, -1, 3), p(1, 1, 3), p(-1, 1, 3), [0.012, 0.02, 0.05]);
  const cut = 0.1, frame = [p(-1, -1), p(1 - cut, -1), p(1, -1 + cut * 2.4), p(1, 1), p(-1 + cut, 1), p(-1, 1 - cut * 2.4)];
  frame.forEach((a, i) => bar(out, a, frame[(i + 1) % frame.length], 4, view, color));
  let y = height / 2 - 22;
  for (const row of rows) { y -= row.size / 2; text(out, row.text, add(add(at, UP, y), view, -2), yaw, row.size, row.color); y -= row.size / 2 + 16; }
}

/** Pads on the floor and rings in the air. time drives the running arrows; 0 keeps them still. */
export function pads(out, list, time) {
  for (const pad of list) {
    const f = [-Math.sin(pad.yaw), 0, -Math.cos(pad.yaw)], r = [Math.cos(pad.yaw), 0, -Math.sin(pad.yaw)];
    if (pad.type === 'ring') {
      const n = 40, spot = (a, k) => add(add(pad.at, r, Math.cos(a) * pad.radius * k), UP, Math.sin(a) * pad.radius * k);
      for (let i = 0; i < n; i++) {
        const a = i / n * 2 * Math.PI, b = (i + 1) / n * 2 * Math.PI, bright = 0.55 + 0.45 * Math.max(0, Math.sin(a * 3 - time * 6));
        quad(out, spot(a, 1.12), spot(b, 1.12), spot(b, 1), spot(a, 1), [bright, 0.85 * bright, 0.2 * bright]);
        if (i % 2) quad(out, spot(a, 1.22), spot(b, 1.22), spot(b, 1.18), spot(a, 1.18), [0.7, 0.35, 0.05]);
      }
      continue;
    }
    const [w, l] = pad.half, tint = pad.type === 'boost' ? [0.15, 1, 0.75] : [1, 0.8, 0.15];
    // On a slope: how much the floor rises per unit forwards, and per unit to the right
    const rise = pad.rise ?? 0, tilt = pad.tilt ?? 0;
    const p = (x, z) => add(add(add(pad.at, r, x), f, z), UP, 1.5 + rise * z + tilt * x);
    for (let i = 0; i < 4; i++) {
      const z = -l + (i + 0.15) * l / 2, k = 0.35 + 0.65 * ((i / 4 - time * 1.8) % 1 + 1) % 1, c = tint.map((v) => v * (1.15 - k)), t = l * 0.2;
      quad(out, p(-w, z), p(0, z + l * 0.28), p(0, z + l * 0.28 + t), p(-w, z + t), c);
      quad(out, p(w, z), p(0, z + l * 0.28), p(0, z + l * 0.28 + t), p(w, z + t), c);
    }
    for (const x of [-w - 8, w + 8]) quad(out, p(x - 3, -l), p(x + 3, -l), p(x + 3, l), p(x - 3, l), tint);
  }
}

/** Your best lap, running ahead of you: a slim figure made of light. */
export function ghost(out, at, yaw, color = [0.55, 0.4, 1]) {
  const f = [-Math.sin(yaw), 0, -Math.cos(yaw)], r = [Math.cos(yaw), 0, -Math.sin(yaw)], p = (x, y, z) => add(add(add(at, r, x), UP, y), f, z);
  const top = p(0, 72, 0), foot = p(0, 0, 0), belt = [p(-13, 44, 0), p(0, 44, 9), p(13, 44, 0), p(0, 44, -9)];
  belt.forEach((a, i) => { const b = belt[(i + 1) % 4], c = color.map((v) => v * (i % 2 ? 0.55 : 0.85)); out.push(...top, ...c, ...a, ...c, ...b, ...c, ...foot, ...c, ...b, ...c, ...a, ...c); });
}
