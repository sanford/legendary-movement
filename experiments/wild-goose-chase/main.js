// Draws the game and turns the page into input for it. The rules are in game.js, the movement in lib/.
import { aimGrapple, eyeHeight, forwardVec, predictWall, rightVec } from './lib/movement.js';
import { TICK } from './lib/params.js';
import { balloon, goose, nan, pie } from './cast.js';
import { BANK, FACING, WATER, buildTown } from './town.js';
import { GOAL, GRAPPLE_WAIT, Game, HEARTS, NIGHT, STARS, bowlSpeed, worth } from './game.js';
import { Batch, Gfx, frame } from './gfx.js';
import { Input } from './input.js';
import { Sound } from './sound.js';

const $ = (id) => document.getElementById(id), canvas = $('view'), world = buildTown(), gfx = new Gfx(canvas, world), input = new Input(canvas), sound = new Sound();
const things = new Batch(), glows = new Batch(), hand = new Batch(), bits = [], calm = matchMedia('(prefers-reduced-motion: reduce)');
const store = { get: (k, d) => { try { return JSON.parse(localStorage.getItem('goose-' + k)) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem('goose-' + k, JSON.stringify(v)); } catch { /* private window */ } } };
let game, prev, cam, playing = false, spare = 0, last = performance.now(), clock = 0, glee = 0, table = 0, hurt = 0, slow = 0, tip = store.get('tips', 0), callTimer;
input.feel = store.get('feel', 1);

function fresh() {
  game = new Game(Math.floor(Math.random() * 2 ** 31), world); prev = [...game.player.pos]; spare = 0; table = 0; glee = 0; hurt = 0; slow = 0; bits.length = 0;
  cam = { eye: 60, step: 0, dip: 0, tilt: 0, normal: [0, 0, 0], fov: 1, stride: 0, bob: 0, lean: [0, 0], swing: [0, 0], vel: [0, 0, 0], shake: 0 };
  input.yaw = FACING; input.pitch = 0; input.clear();
}
function setPlaying(on) {
  playing = on; input.on = on; input.clear(); document.body.classList.toggle('playing', on);
  if (on) { sound.start(); $('call').classList.remove('show'); } else { document.exitPointerLock?.(); $('go').textContent = game.over ? 'Again!' : 'Carry on'; }
}
function lock() { try { canvas.requestPointerLock({ unadjustedMovement: true })?.catch(() => canvas.requestPointerLock()?.catch?.(() => {})); } catch { /* plays without it */ } }
function play(again = false) { if (again || game.over) { fresh(); showIntro(); } lock(); setPlaying(true); }
function showIntro() { $('title').textContent = 'Wild Goose Chase'; $('stars').hidden = true; $('keys').hidden = false; $('rule').hidden = false; }

$('menu').addEventListener('click', () => play());
document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && playing && !game.over) setPlaying(false); });
document.addEventListener('visibilitychange', () => { if (document.hidden && playing) setPlaying(false); });
canvas.addEventListener('mousedown', () => { if (playing && !document.pointerLockElement) lock(); }); // Chrome refuses a lock for a moment after Esc
addEventListener('keydown', (e) => {
  if (e.repeat || e.metaKey || e.ctrlKey) return;
  if (e.code === 'KeyR') play(true);
  else if (e.code === 'KeyM') sound.mute();
  else if (e.code === 'KeyN') { sound.music = !sound.music; }
  else if (e.code === 'BracketLeft' || e.code === 'BracketRight') { input.feel = Math.max(0.2, Math.min(4, input.feel * (e.code === 'BracketLeft' ? 0.85 : 1.18))); store.set('feel', input.feel); call(`Mouse speed ${input.feel.toFixed(2)}`); }
  else if (!playing && (e.code === 'Enter' || e.code === 'Space') && document.activeElement !== $('go')) play();
});

function call(text, color = 'var(--cream)') { const c = $('call'); c.textContent = text; c.style.color = color; c.classList.remove('show'); void c.offsetWidth; c.classList.add('show'); clearTimeout(callTimer); callTimer = setTimeout(() => c.classList.remove('show'), 1700); }
const spray = (at, n, color, push = 160, size = 4, life = 1.2, up = 160) => { for (let i = 0; i < n; i++) bits.push({ at: [...at], v: [(Math.random() - .5) * push * 2, Math.random() * up, (Math.random() - .5) * push * 2], color, size: size * (0.6 + Math.random() * 0.8), life, age: 0, spin: Math.random() * 9 }); };

function heard(e) {
  let where = null;
  if (e.pos) { const d = e.pos.map((v, i) => v - game.player.pos[i]), r = rightVec(input.yaw), far = Math.hypot(...d); where = { far, pan: Math.max(-1, Math.min(1, (d[0] * r[0] + d[2] * r[2]) / (far + 60))) }; }
  sound.event(e, where);
  if (e.type === 'land') cam.dip = Math.min(9, e.fall / 95);
  if (e.type === 'pie') { spray(e.pos, 10, [0.95, 0.7, 0.35], 90, 3); cam.swing[1] += 0.12; if (e.n === 3) call('Quite a stack'); if (e.n === 5) call('Wobbly!'); if (e.n === 8) call('Oh, that’s ridiculous', 'var(--gold)'); }
  if (e.type === 'bank') { glee = e.n > 3 ? 3 : 1.6; table += e.n; call(e.n > 1 ? `${e.n} pies: +${e.points}!` : '+1. Bring a stack next time', 'var(--gold)'); if (e.n > 2) spray([0, 90, 20], 24 + e.n * 8, [1, 0.8, 0.3], 240, 5, 1.8, 420); if (tip < 3) { tip = 3; store.set('tips', 3); } }
  if (e.type === 'bowl') { spray(e.pos, 26, [1, 1, 1], 220, 5, 1.8, 260); slow = 0.10; cam.shake = 5; call(['Honk!', 'Strike!', 'Take that!', 'Goose loose!'][game.bowled % 4]); }
  if (e.type === 'peck') { hurt = 1; cam.shake = 12; spray(e.pos, 8, [1, 1, 1], 120); }
  if (e.type === 'drop') { for (let i = 0; i < e.n; i++) bits.push({ at: [...e.pos], v: [(Math.random() - .5) * 340, 200 + Math.random() * 200, (Math.random() - .5) * 340], pie: true, life: 2, age: 0, spin: Math.random() * 6, size: 1 }); call(`Dropped ${e.n} pie${e.n > 1 ? 's' : ''}`, '#ff9aa8'); }
  if (e.type === 'splash') spray(e.pos, 40, [0.7, 0.88, 1], 200, 6, 1, 420);
  if (e.type === 'more geese') call('Another goose!');
  if (e.type === 'boing') cam.dip = -6;
  if (e.type === 'over') finish(e.why);
}

const many = (n, one, more = one + 's') => `${n} ${n === 1 ? one : more}`;
function finish(why) {
  const best = store.get('best', 0), s = game.score, stars = STARS.filter((n) => s >= n).length, record = s > best && s > 0; if (record) store.set('best', s);
  setTimeout(() => {
    if (!game.over) return;
    setPlaying(false); $('title').textContent = why === 'won' ? ['', 'Nan’s chuffed!', 'Pie hero!', 'Legend of the crust!'][stars] : why === 'goosed' ? 'You’ve been goosed' : 'Sunrise!';
    $('stars').hidden = false; $('stars').innerHTML = STARS.map((_, i) => `<span class="${why === 'won' && i < stars ? '' : 'no'}">🥧</span>`).join('');
    const next = STARS.find((n) => n > s);
    $('story').innerHTML = `<em>${s} points</em>${record ? ', your best yet' : `. Best ${Math.max(best, s)}`}. ${many(game.delivered, 'pie')} home, tallest stack ${game.best}, ${many(game.bowled, 'goose', 'geese')} bowled over. ${why === 'goosed' ? 'Keep moving: a slide knocks a goose for six.' : why === 'dawn' ? `Nan wanted ${GOAL}. Carry more at once: 6 pies in one go are worth 21, one at a time only 6.` : next ? `Next pie at ${next}.` : 'Nan has run out of table.'}`;
    $('keys').hidden = true; $('rule').hidden = true;
  }, 1300);
}

function simulate() {
  prev = [...game.player.pos]; const before = [...game.player.vel];
  game.tick(input.take());
  const p = game.player; if (Math.hypot(...p.pos.map((v, i) => v - prev[i])) > 60) { prev = [...p.pos]; cam.step = 0; }
  if (p.stepOffset) cam.step -= p.stepOffset;
  // The stack leans away from whatever you do: a damped spring pushed by your acceleration.
  const r = rightVec(input.yaw), a = p.vel.map((v, i) => v - before[i]), push = [a[0] * r[0] + a[2] * r[2], a[1]];
  for (const i of [0, 1]) { cam.swing[i] += -push[i] * 0.0011 - cam.lean[i] * 0.05 - cam.swing[i] * 0.07; cam.lean[i] = Math.max(-0.5, Math.min(0.5, cam.lean[i] + cam.swing[i] * 0.28)); }
  for (const e of game.events) heard(e);
}

function draw(alpha, dt) {
  const p = game.player, P = game.P, pos = prev.map((v, i) => v + (p.pos[i] - v) * alpha), ease = (k) => 1 - Math.exp(-k * dt), speed = game.speed, still = calm.matches;
  clock += dt; glee = Math.max(0, glee - dt); hurt = Math.max(0, hurt - dt * 1.4);
  things.clear(); glows.clear(); hand.clear();
  cam.eye += (eyeHeight(p) - cam.eye) * ease(16); cam.step *= 1 - ease(14); cam.dip *= 1 - ease(9); cam.shake *= 1 - ease(8);
  const pace = playing && !p.sliding && (p.grounded || p.wall) ? Math.hypot(...p.vel) : 0, foot = Math.floor(cam.stride);
  cam.stride += pace * dt / 95; if (Math.floor(cam.stride) !== foot) sound.step(); cam.bob += ((pace > 60 ? 1 : 0) - cam.bob) * ease(8);
  const soon = p.wall ? null : predictWall(p, P, world), lean = p.wall ? 1 : soon?.closeness ?? 0; if (lean) cam.normal = p.wall?.normal ?? soon.normal;
  cam.tilt += (lean * P.wallTilt * Math.PI / 180 - cam.tilt) * ease(8); cam.fov += ((p.sliding ? 1.07 : 1) * (1 + Math.min(0.10, Math.max(0, speed - 260) / 4000)) - cam.fov) * ease(8);

  let eye = [pos[0], pos[1] + cam.eye + cam.step - cam.dip - Math.abs(Math.cos(cam.stride * Math.PI)) * 2 * cam.bob, pos[2]], yaw = input.yaw, pitch = input.pitch, fov = P.fov * cam.fov;
  if (cam.shake > 0.2 && !still) { yaw += Math.sin(clock * 71) * cam.shake * 0.002; pitch += Math.cos(clock * 63) * cam.shake * 0.002; }
  if (!playing && (!game.time || game.over)) { const a = still ? 0.6 : clock * 0.07 + 0.6; eye = [Math.sin(a) * 1050, 430, Math.cos(a) * 1050]; yaw = a - 0.32; pitch = -0.24; fov = 95; } // the title screen circles the town
  const forward = forwardVec(yaw, pitch), r = rightVec(yaw), side = r[0] * cam.normal[0] + r[2] * cam.normal[2], t = Math.tan(cam.tilt * side), up = [r[0] * t, 1, r[2] * t];

  // pies out in town
  game.pies.forEach((q, i) => {
    if (!q.out) return;
    const y = q.pos[1] + 12 + (q.balloon ? 8 * Math.sin(clock * 1.2 + i) : 3 * Math.sin(clock * 2.4 + i)), at = [q.pos[0], y, q.pos[2]];
    pie(things, frame(at, [0.18, clock * 0.9 + i, 0]), [0, 0, 0], 1.7, i, 0.28); if (q.balloon) balloon(things, at, clock, i);
    const far = Math.hypot(at[0] - eye[0], at[2] - eye[2]), wide = Math.max(26, far * 0.022), m = frame(at);
    glows.put('tube', m, [0, 330, 0], [wide, 640, wide], [1, 0.62, 0.22], 0.20); glows.put('ball', m, [0, 4, 0], [95, 80, 95], [1, 0.6, 0.2], 0.28);
  });
  const home = frame([BANK.x, 0, BANK.z]); // Nan's light goes up when you have something for her
  glows.put('tube', home, [0, 850, 0], [90, 1250, 90], [1, 0.30, 0.45], game.carried ? 0.42 : 0.12); glows.put('tube', home, [0, 3, 0], [BANK.r * 2, 5, BANK.r * 2], [1, 0.45, 0.4], game.carried ? 0.5 + 0.2 * Math.sin(clock * 5) : 0.15);
  nan(things, [0, 0, -72], Math.atan2(-pos[0], -(pos[2] + 72)), clock, Math.min(1, glee));
  for (let i = 0; i < Math.min(table, 40); i++) pie(things, frame([(i % 5) * 26 - 52, 38 + Math.floor(i / 10) * 9, -40 + Math.floor(i / 5) % 2 * 22]), [0, 0, 0], 0.95, i * 7);
  for (const [a, b] of [[[-190, -190], [190, -190]], [[190, -190], [190, 190]], [[190, 190], [-190, 190]], [[-190, 190], [-190, -190]]]) for (let i = 1; i < 8; i++) { const k = i / 8; things.put('ball', frame([a[0] + (b[0] - a[0]) * k, 198 - 95 * k * (1 - k) + 3 * Math.sin(clock * 2 + i), a[1] + (b[1] - a[1]) * k]), [0, 0, 0], [12, 14, 12], [[1, .72, .3], [1, .42, .45], [.55, .85, 1]][i % 3], 0.9); }
  { const m = frame([-1320, 300, 1160 * -1 + 100], [0, 0, still ? 0 : clock * 0.6]); for (let i = 0; i < 4; i++) { const f = { at: m.at, axes: frame([0, 0, 0], [0, 0, (still ? 0 : clock * 0.6) + i * Math.PI / 2]).axes }; things.put('box', f, [0, 95, 4], [7, 190, 5], [0.45, 0.30, 0.22]); things.put('box', f, [19, 110, 5], [32, 150, 2], [0.96, 0.92, 0.82], 0.1); } things.put('ball', m, [0, 0, 4], [26, 26, 26], [0.6, 0.25, 0.22]); }
  for (const g of game.geese) { const me = { ...g, pos: g.pos.map((v, i) => v + g.vel[i] * alpha * TICK) }; if (g.state === 'windup') me.look = Math.atan2(g.pos[0] - pos[0], g.pos[2] - pos[2]); goose(things, me, clock); if (g.state === 'windup' || g.state === 'dive') glows.put('ball', frame(me.pos), [0, 0, 0], [110, 110, 110], [1, 0.12, 0.1], 0.45); }
  for (let i = bits.length - 1; i >= 0; i--) {
    const b = bits[i]; b.age += dt; if (b.age > b.life) { bits.splice(i, 1); continue; }
    b.v[1] -= (b.pie ? 640 : 330) * dt; b.v = b.v.map((v) => v * (1 - dt * (b.pie ? 0.2 : 1.6))); b.at = b.at.map((v, k) => v + b.v[k] * dt);
    const m = frame(b.at, [b.age * b.spin, b.spin, b.age * 3]), k = b.size * (1 - (b.age / b.life) ** 3);
    if (b.pie) pie(things, m, [0, 0, 0], 1, i); else things.put('box', m, [0, 0, 0], [k * 1.8, k * 0.5, k], b.color, 0.3);
  }

  // Nan's wool
  const g = p.grapple, view = { at: eye, axes: [r, null, forward.map((v) => -v)] };
  view.axes[1] = [view.axes[2][1] * r[2] - view.axes[2][2] * r[1], view.axes[2][2] * r[0] - view.axes[2][0] * r[2], view.axes[2][0] * r[1] - view.axes[2][1] * r[0]];
  if (g) {
    const from = eye.map((v, i) => v - r[i] * 13 - view.axes[1][i] * 14 + forward[i] * 22), k = g.attachTick === null ? Math.min(1, (p.tick + alpha - g.startTick) / Math.max(1, g.travel)) : 1, to = from.map((v, i) => v + (g.point[i] - v) * k), sag = g.attachTick === null ? 26 : Math.max(0, Math.min(40, (g.rope ?? 0) - Math.hypot(...g.point.map((v, i) => v - pos[i]))));
    let a = from; for (let i = 1; i <= 14; i++) { const q = i / 14, b = from.map((v, j) => v + (to[j] - v) * q + (j === 1 ? -sag * 4 * q * (1 - q) : 0)), d = b.map((v, j) => v - a[j]), l = Math.hypot(...d); if (l > 0.01) things.put('box', frame(a.map((v, j) => (v + b[j]) / 2), [Math.asin(d[1] / l), Math.atan2(-d[0], -d[2]), 0]), [0, 0, 0], [1.7, 1.7, l + 1], [1, 0.45, 0.62], 0.45); a = b; }
    things.put('ball', frame(to), [0, 0, 0], [15, 15, 15], [1, 0.45, 0.62], 0.35);
  }
  // your hands, drawn last over everything
  const bob = Math.sin(cam.stride * Math.PI) * cam.bob, KNIT = [0.28, 0.56, 0.56], SKIN = [0.90, 0.66, 0.52], n = game.carried;
  const hold = { at: eye.map((v, i) => v + r[i] * (16.5 + bob * 0.5) + view.axes[1][i] * (-15 - Math.abs(bob) * 0.6 - cam.lean[1] * 6 + (n ? 0 : -2)) + forward[i] * 27), axes: view.axes };
  hand.put('tube', hold, [3, -6, 8], [5.4, 22, 5.4], KNIT, 0, [0.9, 0, -0.25]); hand.put('ball', hold, [0, 0, 0], [6, 5, 7.5], SKIN); if (n) hand.put('ball', hold, [-4, 1.6, 0], [2.4, 2.4, 6], SKIN);
  let tower = { at: hold.at.map((v, i) => v + view.axes[1][i] * 3.4), axes: view.axes };
  for (let i = 0; i < n; i++) {
    pie(hand, tower, [0, 0, 0], 0.36, i, 0.45);
    const w = 0.05 * Math.sin(clock * 5 + i * 0.6) * Math.min(1, i / 4) * (speed / 400 + 0.2);
    const sway = cam.lean[0] * 0.28 + w, c = Math.cos(sway), s = Math.sin(sway), [ax, ay, az] = tower.axes;
    const axes = [ax.map((v, j) => v * c - ay[j] * s), ay.map((v, j) => v * c + ax[j] * s), az];
    tower = { at: tower.at.map((v, j) => v + axes[1][j] * 3.9), axes };
  }
  const left = { at: eye.map((v, i) => v - r[i] * (17 - bob * 0.5) + view.axes[1][i] * (g ? -12 : -17 - Math.abs(bob) * 0.6) + forward[i] * 26), axes: view.axes };
  hand.put('tube', left, [-3, -6, 8], [5.4, 22, 5.4], KNIT, 0, [0.9, 0, 0.25]); hand.put('ball', left, [0, 0, 0], [6, 5, 7.5], SKIN); hand.put('ball', left, [1, 3.6, -2], [6, 6, 6], [1, 0.45, 0.62], 0.1);

  const ground = world.trace(pos, [pos[0], WATER - 40, pos[2]], [-14, 0, -14], [14, 60, 14]), dawn = Math.min(1, game.time / NIGHT);
  const shot = gfx.draw({ eye, forward, up, fov, dawn, time: still ? 0 : clock, feet: [pos[0], ground.end[1], pos[2], !p.grounded && playing ? 1 : 0], things, glows, hand: playing || game.time && !game.over ? hand : new Batch() });
  hud(shot, eye, forward, view.axes[1], r, speed);
}

const text = (id, v) => { const e = $(id); if (e.textContent !== v) e.textContent = v; };
function hud(shot, eye, forward, upv, r, speed) {
  const p = game.player, n = game.carried, need = bowlSpeed(n), fast = Math.hypot(...p.vel), hot = game.bowling && playing, left = Math.max(0, NIGHT - game.time);
  text('points', String(game.score)); text('goal', game.score >= GOAL ? 'points. Nan’s happy, keep going!' : `of ${GOAL} points`);
  const hearts = Array.from({ length: HEARTS }, (_, i) => `<i class="${i < game.hearts ? '' : 'lost'}">❤️</i>`).join(''); if ($('hearts').dataset.n !== String(game.hearts)) { $('hearts').innerHTML = hearts; $('hearts').dataset.n = game.hearts; }
  $('sun').style.left = `${Math.min(100, game.time / NIGHT * 100)}%`; text('clock', left > 30 ? 'until sunrise' : `${Math.ceil(left)} seconds!`); $('clock').classList.toggle('late', left <= 30);
  const c = n ? `<b>${n} ${n > 1 ? 'pies' : 'pie'}</b><br>worth ${worth(n)}, next one makes it ${worth(n + 1)}` : 'No pies. Look for the orange lights'; if ($('carry').dataset.t !== c) { $('carry').innerHTML = c; $('carry').dataset.t = c; }
  $('fill').style.width = `${Math.min(100, fast / 7)}%`; $('mark').style.left = `${need / 7}%`; text('word', hot ? 'Goose-proof' : 'Peckable! Speed up'); document.body.classList.toggle('hot', hot);
  $('hurt').style.opacity = hurt;
  const waiting = game.time < game.woolAt; $('cross').className = `hud ${waiting ? 'wait' : !p.grapple && aimGrapple(p, input.yaw, input.pitch, game.P, world) ? 'near' : ''}`;
  // Arrows for angry geese you can't see
  const angry = game.geese.filter((g) => g.state === 'windup' || g.state === 'dive'), box = $('arrows'); while (box.children.length < angry.length) box.append(document.createElement('span')); while (box.children.length > angry.length) box.lastChild.remove();
  angry.forEach((g, i) => { const d = g.pos.map((v, j) => v - eye[j]), x = d[0] * r[0] + d[2] * r[2], y = d.reduce((a, v, j) => a + v * upv[j], 0), z = d.reduce((a, v, j) => a + v * forward[j], 0), seen = z > 0 && Math.abs(x / z) < shot?.tx * 0.92 && Math.abs(y / z) < shot?.ty * 0.92, a = Math.atan2(x, z > 0 ? y : Math.min(y, -Math.abs(z) * .4)); box.children[i].style.cssText = seen ? 'display:none' : `transform:rotate(${a}rad) translateY(-${Math.min(innerWidth, innerHeight) * 0.36}px)`; });
  if (tip === 0 && game.carried) tip = 1;
  text('tip', tip >= 3 ? '' : n >= 2 ? 'Take them to Nan: the pink light in the middle of town. Or be greedy' : n ? 'One pie is one point. Two are three. Get another' : 'Follow an orange light to a pie');
}

function loop(now) {
  const dt = Math.max(0, Math.min(0.1, (now - last) / 1000)); last = now;
  if (playing) { slow = Math.max(0, slow - dt); spare += dt * (slow ? 0.25 : 1); while (spare >= TICK) { simulate(); spare -= TICK; } }
  draw(spare / TICK, dt); sound.update(playing ? Math.hypot(...game.player.vel) : 0, playing && game.player.sliding && game.player.grounded, game.carried, playing && !game.over && sound.music);
  requestAnimationFrame(loop);
}
fresh(); requestAnimationFrame(loop);
window.goose = { get game() { return game; }, input }; // for the test player, which only reads it
