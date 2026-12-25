// Short scripted runs, one per move. Used for the README clips and the conformance runs.
import { box, len2 } from '../src/world.js';

export const TF = 'Titanfall-inspired, multiplayer', APEX = 'Apex-inspired';
export const floor = box(0, -64, 0, 12000, 64, 12000);
const heading = (s) => Math.atan2(-s.vel[0], -s.vel[2]);
const W = { forward: 1 };
const hop = (s, m) => { const j = s.grounded && !m.was; m.was = s.grounded; return j; };

// skip: ticks run before recording. cam: offset from player. input(s, i, m): m is scratch memory per run.
export const CLIPS = {
  slide: { cam: [330, 110, 60], skip: 25, ticks: 105, input: (s, i) => ({ ...W, crouch: i > 50 }) },
  'double-jump': { cam: [420, 120, 60], skip: 25, ticks: 120, input: (s, i) => ({ ...W, jumpPressed: i === 38 || i === 67 }) },
  slidehop: { cam: [420, 130, 60], skip: 30, ticks: 150, input: (s, i, m) => ({ ...W, crouch: i > 45, jumpPressed: i > 60 && hop(s, m) }) },
  'air-strafe': { cam: [50, 400, 250], skip: 55, ticks: 150, input: (s, i, m) => {
    const c = { crouch: i > 45, jumpPressed: i > 50 && hop(s, m) };
    if (s.grounded || i < 58) return { ...W, ...c, yaw: i < 58 ? 0 : heading(s) };
    return { ...c, side: 1, yaw: heading(s) + Math.asin(Math.min(1, 51 / len2(s.vel))) };
  } },
  'tap-strafe': { cam: [50, 340, 220], skip: 40, ticks: 100, input: (s, i, m) => {
    m.yaw ??= 0;
    if (i > 66 && i < 92) m.yaw -= 0.06;
    return { ...W, yaw: m.yaw, crouch: i > 45 && i < 70, jumpPressed: i === 60, lurch: i > 66 && i < 92 && i % 2 === 0 };
  } },
  'wall-run': { cam: [-380, 90, 170], skip: 20, ticks: 150, brushes: [box(92, 0, -700, 24, 330, 1300, 'wall')], input: (s, i) => ({ ...W, yaw: s.wall || i > 75 ? 0 : -0.32, jumpPressed: i === 40 || i === 135 }) },
  'wall-kick': { cam: [0, 300, 330], skip: 0, ticks: 120, pos: [0, 60, 0], vel: [260, 260, -480], brushes: [box(105, 0, -900, 24, 300, 2600, 'wall'), box(-105, 0, -900, 24, 300, 2600, 'wall')],
    input: (s, i, m) => { if (s.wall) m.dir = Math.sign(s.wall.normal[0]); return { ...W, side: m.dir ?? 0, jumpPressed: !!s.wall && s.tick + 1 - s.wall.startTick === 1 }; } },
  climb: { preset: APEX, cam: [330, 90, 190], skip: 5, ticks: 105, brushes: [box(0, 0, -250, 360, 180, 260, 'wall')], input: (s, i) => ({ ...W, jumpPressed: i === 16 }) },
  'wall-bounce': { preset: APEX, cam: [420, 120, 110], skip: 5, ticks: 110, brushes: [box(0, 0, -330, 500, 420, 24, 'wall'), box(0, 0, -30, 400, 80, 150, 'prop')], pos: [0, 0, -300],
    input: (s, i, m) => { const go = s.climb && s.pos[1] >= 20 && !m.done; if (go) m.done = true; return { forward: m.done ? 0 : 1, jumpPressed: i === 20 || !!go }; } },
  mantle: { cam: [330, 110, 120], skip: 10, ticks: 80, brushes: [box(0, 0, -330, 360, 90, 260, 'ramp')], input: (s, i) => ({ ...W, jumpPressed: i === 28 }) },
  'mantle-jump': { cam: [400, 120, 90], skip: 15, ticks: 105, brushes: [box(0, 0, -330, 360, 90, 200, 'ramp')],
    input: (s, i, m) => { if (s.mantle) m.t = (m.t ?? 0) + 1; return { ...W, jumpPressed: i === 28 || m.t === 14 }; } },
  // The same ledge and settings for these two, so you can see one go higher and further. stage only changes the floor that is drawn.
  'mantle-boost': { stage: [box(0, -40, -700, 360, 40, 2000)], preset: APEX, cam: [400, 120, 90], skip: 15, ticks: 105, brushes: [box(0, 0, -330, 360, 90, 200, 'ramp')],
    input: (s, i, m) => { if (s.mantle) m.t = (m.t ?? 0) + 1; return { ...W, jumpPressed: i === 28 || m.t === 14 }; } },
  superglide: { stage: [box(0, -40, -700, 360, 40, 2000)], preset: APEX, cam: [400, 120, 90], skip: 15, ticks: 105, brushes: [box(0, 0, -330, 360, 90, 200, 'ramp')],
    input: (s, i, m) => { if (s.mantle) m.t = (m.t ?? 0) + 1; return { ...W, jumpPressed: i === 28 || m.t === 14, crouch: m.t >= 15 }; } },
  grapple: { cam: [620, 150, 200], skip: 25, ticks: 130, brushes: [box(0, 330, -900, 500, 40, 60, 'hook')],
    input: (s, i) => ({ ...W, pitch: i < 60 ? Math.atan2(345 - s.pos[1] - 60, s.pos[2] + 870) : 0.1, grapplePressed: i === 40, jumpPressed: !!s.grapple && s.pos[2] < -740 }) },
};

/** Plays the practice world's gauntlet from start to finish. */
export function gauntletBot({ x: X }) {
  let airAge = 0;
  const jumpAt = [260, -540, -1940];                       // platform edges
  const kicks = [-1250, -2480, -2980];                     // leave each wall about here
  return (s) => {
    const [x, y, z] = s.pos;
    airAge = s.grounded || s.wall ? 0 : airAge + 1;
    const i = { forward: 1, yaw: 0 };
    if (s.grapple) { i.pitch = 0.3; i.jumpPressed = s.grapple.attachTick !== null && z < -6350; return i; }
    if (z < -4150 && z > -5780) { i.crouch = z > -5300; return i; }              // slide the slope
    if (z <= -5780 && z > -6300) return { ...i, pitch: Math.atan2(125 - y - 60, z + 6460), grapplePressed: true };
    if (s.grounded) {
      i.jumpPressed = jumpAt.some((e) => z < e + 12 && z > e - 40);
      i.yaw = Math.atan2(x - X, 200) * 0.8;                // drift back to the centre line
      return i;
    }
    if (s.wall) { i.jumpPressed = kicks.some((k) => z < k && z > k - 60); return i; }
    const goal = z < -500 && z > -1250 ? -1 : z < -1900 && z > -2480 ? 1 : z <= -2480 && z > -2980 ? -1 : z <= -2980 && z > -3600 ? 1 : 0;
    i.side = goal;
    if (goal === 0) i.yaw = Math.atan2(x - X, 300);
    i.jumpPressed = airAge === 30 && !(z < -1250 && z > -1950); // that hop lands without the double jump
    return i;
  };
}
