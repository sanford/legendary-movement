import { World, box, ramp } from './world.js';

// Practice stations 1-6 and 8 sit on one big floor; 7 is a timed gauntlet over a void.
export function buildLevel() {
  const b = [box(200, -64, -2600, 5200, 64, 7600, 'floor')];

  // 1: open runway for slidehops and strafing, with hurdles to one side
  for (let i = 0; i < 5; i++) b.push(box(-2250, 0, -400 - i * 500, 200, 40, 24, 'prop'));

  // Posts close to the running lines: nearby things rushing past are what make speed visible.
  for (let z = 700; z > -2500; z -= 256) b.push(box(-1740, 0, z, 16, 150, 16, 'prop'), box(-2060, 0, z, 16, 150, 16, 'prop'));
  for (let z = 700; z > 300; z -= 128) b.push(box(-440, 0, z, 16, 150, 16, 'prop'));

  // 2: slide slope, kicker, stairs
  b.push(box(-1300, 0, 700, 400, 600, 400, 'floor'), ramp(-1300, 0, 500, -1000, 400, 600));
  b.push(ramp(-1300, 0, -2300, -1900, 400, 120));
  for (let i = 0; i < 12; i++) b.push(box(-1560, 0, 400 - i * 32, 100, 16 * (i + 1), 32, 'prop'));

  // 3: a long straight wall
  b.push(box(-600, 0, -900, 24, 420, 2400, 'wall'));

  // 4: parallel walls for chained kicks
  b.push(box(40, 0, -1200, 24, 800, 3200, 'wall'), box(364, 0, -1200, 24, 800, 3200, 'wall'));

  // 5: curved wall, run the inside
  const R = 800, N = 28;
  for (let i = 0; i < N; i++) {
    const a = -Math.PI * 0.1 + (i / (N - 1)) * Math.PI * 1.2;
    b.push(box(1500 + Math.cos(a) * R, 0, -900 - Math.sin(a) * R, 24, 420, (R * Math.PI * 1.2) / (N - 1) + 14, 'wall', a));
  }

  // 6: grapple field
  for (const [x, z, h] of [[-600, -3700, 700], [300, -4000, 900], [1100, -3700, 700], [-200, -4700, 800], [800, -4900, 1000], [1700, -4600, 800], [-1100, -4800, 900], [300, -5700, 1000]])
    b.push(box(x, 0, z, 140, h, 140, 'hook'));
  b.push(box(300, 640, -4400, 1400, 40, 60, 'hook'), box(300, 760, -5300, 1800, 40, 60, 'hook'));

  // 8: a climbable block, facing bounce wall and landing, then a row of superglide ledges
  b.push(box(-2050, 0, -3500, 400, 180, 200, 'wall'));
  b.push(box(-2050, 0, -4400, 400, 420, 24, 'wall'), box(-2050, 0, -4110, 400, 110, 180, 'prop'));
  for (let i = 0; i < 6; i++) b.push(box(-1550, 0, -3350 - i * 560, 240, 90, 160, 'ramp'));

  // 7: gauntlet at x = 4000: jump, wall run, kick chain, slope, grapple gap, finish
  const X = 4000;
  b.push(box(X, -64, 600, 400, 64, 700, 'floor'));
  b.push(box(X, -64, -325, 400, 64, 450, 'floor'));
  b.push(box(X - 160, -100, -1050, 24, 500, 900, 'wall'));
  b.push(box(X, -64, -1750, 400, 64, 400, 'floor'));
  b.push(box(X + 150, -100, -2350, 24, 700, 700, 'wall'), box(X - 150, -100, -2850, 24, 700, 700, 'wall'), box(X + 150, -100, -3350, 24, 700, 700, 'wall'));
  b.push(box(X, -64, -3950, 500, 64, 500, 'floor'));
  b.push(ramp(X, -564, -4200, -5200, 500, 500), box(X, -628, -4700, 500, 64, 1000, 'floor'));
  b.push(box(X, -628, -5500, 500, 64, 600, 'floor'));
  b.push(box(X, 100, -6500, 500, 50, 80, 'hook'), box(X, -628, -7400, 600, 64, 800, 'finish'));

  const world = new World(b);
  world.killY = -1000;
  world.stations = [
    { name: 'Runway: slidehop and air strafe', pos: [-1900, 1, 1000], yaw: 0 },
    { name: 'Slope: slide for speed', pos: [-1300, 601, 800], yaw: 0 },
    { name: 'Straight wall run', pos: [-520, 1, 900], yaw: 0 },
    { name: 'Wall-kick corridor', pos: [202, 1, 900], yaw: 0 },
    { name: 'Curved wall', pos: [1700, 1, 100], yaw: -0.5 },
    { name: 'Grapple field', pos: [300, 1, -3100], yaw: 0 },
    { name: 'Gauntlet (timed)', pos: [X, 1, 850], yaw: 0 },
    { name: 'Climb, wall bounce, mantle moves', pos: [-1800, 1, -2850], yaw: 0 },
  ];
  world.course = { x: X, startZ: 250, finishZ: -7000 };
  return world;
}
