// The town: four islands round Nan's plaza, made of the library's boxes and ramps. Units are inches. North is -Z.
import { World, box, ramp } from './lib/world.js';

export const WATER = -70;
export const BANK = { x: 0, z: 0, r: 150 };
export const START = [-230, 1, 60], FACING = -1.84; // toward the planks to the market

// A brush's `kind` is ours to use: [material, colour] for its sides and top. Materials are drawn in gfx.js.
const M = { cobble: 0, house: 1, tile: 2, plank: 3, grass: 4, stripe: 5, brick: 6, leaf: 7 };
const skin = (side, sideColor, top, topColor) => ({ side: [M[side], sideColor], top: [M[top], topColor] });
const STONE = skin('brick', [0.42, 0.40, 0.46], 'cobble', [0.56, 0.52, 0.56]);
const LAWN = skin('brick', [0.42, 0.40, 0.46], 'grass', [0.33, 0.52, 0.31]);
const WOOD = skin('plank', [0.52, 0.35, 0.24], 'plank', [0.66, 0.46, 0.30]);
const BRICK = skin('brick', [0.62, 0.33, 0.27], 'brick', [0.40, 0.24, 0.22]);
const LEAF = skin('leaf', [0.24, 0.47, 0.30], 'leaf', [0.31, 0.56, 0.32]);
const HOARDING = skin('stripe', [0.93, 0.66, 0.25], 'plank', [0.66, 0.46, 0.30]);
const PAINT = [[0.93, 0.72, 0.52], [0.86, 0.50, 0.46], [0.56, 0.71, 0.74], [0.95, 0.84, 0.58], [0.73, 0.62, 0.78], [0.62, 0.76, 0.58]];
const ROOF = [[0.68, 0.30, 0.25], [0.36, 0.38, 0.52], [0.50, 0.30, 0.40]];

export function buildTown() {
  const brushes = [], pies = [], awnings = [];
  const add = (...b) => brushes.push(...b);
  let n = 0;

  // Nan's plaza, her table, and the four posts and roof of the bandstand
  add(box(0, -200, 0, 700, 200, 700, STONE));
  add(box(0, 0, -30, 130, 34, 46, WOOD));
  for (const [x, z] of [[-190, -190], [190, -190], [-190, 190], [190, 190]]) add(box(x, 0, z, 16, 210, 16, WOOD));
  add(box(0, 210, 0, 440, 16, 440, skin('stripe', [0.90, 0.32, 0.36], 'stripe', [0.90, 0.32, 0.36])));

  for (const [sx, sz, name] of [[1, -1, 'row'], [1, 1, 'market'], [-1, 1, 'works'], [-1, -1, 'green']]) {
    const ground = name === 'green' ? LAWN : STONE;
    const at = (u, v) => [u * sx, v * sz];
    const slab = (u0, u1, v0, v1, kind, y = -200, h = 200) => { const [x, z] = at((u0 + u1) / 2, (v0 + v1) / 2); add(box(x, y, z, u1 - u0, h, v1 - v0, kind)); };
    const pie = (u, v, y, balloon = false) => { const [x, z] = at(u, v); pies.push({ pos: [x, y, z], balloon, place: name }); };
    const house = (u, v, w, d, h, roof = 0) => {
      const [x, z] = at(u, v), k = n++, tiles = ROOF[k % ROOF.length];
      add(box(x, 0, z, w, h, d, skin('house', PAINT[k % PAINT.length], 'tile', tiles)));
      if (roof) { const r = skin('house', PAINT[k % PAINT.length], 'tile', tiles); add(ramp(x, h, z, z + d / 2, w, roof, r), ramp(x, h, z, z - d / 2, w, roof, r)); }
    };
    const stack = (u, v, y, h, s = 56) => { const [x, z] = at(u, v); add(box(x, y, z, s, h, s, BRICK)); };
    const awning = (u, v, w = 150, d = 120, y = 62) => { const [x, z] = at(u, v), b = box(x, y, z, w, 12, d, skin('stripe', [0.90, 0.32, 0.36], 'stripe', [0.90, 0.32, 0.36])); add(b); awnings.push({ x, z, w, d, y: y + 12 }); for (const a of [-1, 1]) add(box(x + a * (w / 2 - 6), 0, z, 8, y, 8, WOOD)); };

    slab(170, 1700, 590, 1700, ground); slab(590, 1700, 170, 590, ground);
    // Planks over the canals: one from the plaza to each island, one between neighbours
    if (sx === sz) slab(350, 590, 205, 295, WOOD, -14, 14); else slab(205, 295, 350, 590, WOOD, -14, 14);
    if (sz > 0) slab(-170, 170, 1100, 1210, WOOD, -14, 14);
    if (sz < 0 && sx > 0) slab(-170, 170, 1100, 1210, WOOD, -14, 14);
    if (sz > 0) { const [x] = at(1150, 0); add(box(x, -14, 0, 110, 14, 340, WOOD)); }

    if (name === 'row') { // tall houses with gables and chimneys
      house(790, 400, 300, 240, 170, 80); house(1210, 400, 300, 240, 230); house(1560, 420, 200, 300, 160, 90);
      house(420, 860, 300, 300, 190); house(860, 880, 320, 320, 250); house(1330, 900, 340, 280, 180, 100);
      house(420, 1420, 320, 320, 220, 90); house(860, 1420, 280, 300, 160); house(1350, 1440, 340, 320, 300);
      stack(1290, 340, 230, 130); stack(960, 960, 250, 110); stack(480, 940, 190, 150); stack(1450, 1540, 300, 120);
      awning(640, 860); awning(1080, 1420); awning(1010, 250, 120, 100);
      pie(790, 385, 246); pie(1210, 460, 234); pie(860, 800, 254); pie(960, 960, 364); pie(480, 940, 344); pie(1350, 1380, 304); pie(1080, 1180, 0); pie(640, 1120, 230, true);
    }
    if (name === 'market') { // low roofs and awnings
      house(800, 380, 320, 220, 110); house(1360, 400, 420, 240, 140, 70);
      house(420, 880, 280, 380, 120); house(900, 860, 260, 260, 200); house(1420, 880, 340, 300, 110);
      house(430, 1430, 320, 280, 170, 90); house(960, 1450, 400, 240, 100); house(1500, 1430, 240, 340, 220);
      awning(1070, 380, 120, 160); awning(660, 880, 130, 170); awning(1150, 860, 130, 170); awning(700, 1430, 110, 160); awning(1250, 1430, 130, 180);
      stack(1500, 1430, 220, 140); stack(1420, 880, 110, 110);
      pie(800, 380, 114); pie(1420, 880, 224); pie(900, 860, 204); pie(960, 1450, 104); pie(1500, 1430, 364); pie(660, 1150, 0); pie(1200, 1160, 0); pie(1150, 860, 330, true); pie(1070, 380, 320, true);
    }
    if (name === 'works') { // long hoardings to run along, a ramp to slide down, a water tower
      slab(420, 1240, 700, 736, HOARDING, 0, 330); slab(420, 1240, 980, 1016, HOARDING, 0, 330);
      house(1500, 840, 220, 420, 260); house(840, 380, 360, 220, 150); house(1400, 380, 340, 220, 200, 80);
      const [x, z] = at(480, 1420); add(ramp(x, 0, z + 210 * sz, z - 210 * sz, 300, 220, WOOD));
      house(860, 1440, 320, 340, 220); stack(1340, 1400, 0, 420, 110); add(box(...[at(1340, 1400)[0], 420, at(1340, 1400)[1]], 240, 90, 240, WOOD));
      awning(1120, 380, 120, 150); awning(1120, 1420, 130, 170); awning(1560, 1380, 130, 150);
      pie(620, 858, 170, true); pie(840, 858, 190, true); pie(1060, 858, 170, true); pie(1500, 840, 264); pie(840, 380, 154); pie(1340, 1400, 514); pie(860, 1440, 224); pie(480, 1580, 224); pie(1330, 1140, 0);
    }
    if (name === 'green') { // the geese live here: trees, hedges and a windmill
      const tree = (u, v, h, s) => { const [tx, tz] = at(u, v); add(box(tx, 0, tz, 34, h, 34, WOOD), box(tx, h, tz, s, s * 0.7, s, LEAF, 0.4)); };
      tree(760, 340, 130, 170); tree(1180, 380, 190, 200); tree(1560, 330, 140, 170); tree(360, 840, 160, 180); tree(740, 880, 220, 210); tree(420, 1500, 200, 200); tree(1540, 1540, 150, 190);
      slab(960, 1420, 640, 690, LEAF, 0, 70); slab(980, 1030, 960, 1400, LEAF, 0, 90); slab(520, 800, 1240, 1290, LEAF, 0, 60);
      const [x, z] = at(1320, 1160); add(box(x, 0, z, 190, 380, 190, skin('house', [0.95, 0.91, 0.82], 'tile', ROOF[0])));
      awning(1320, 960, 150, 130); awning(900, 1540, 150, 150); awning(620, 640, 150, 130);
      pie(760, 340, 253); pie(1180, 380, 334); pie(740, 880, 371); pie(420, 1500, 344); pie(1320, 1160, 384); pie(1190, 800, 0); pie(700, 1420, 0); pie(1540, 1540, 287); pie(900, 1540, 330, true);
    }
  }
  return Object.assign(new World(brushes), { pies, awnings });
}
