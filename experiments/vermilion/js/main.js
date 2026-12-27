// Ties it together: input, a fixed 60 Hz tick, the camera, the words on screen.
import { aimGrapple, eyeHeight, forwardVec, predictWall, rightVec } from '../lib/movement.js';
import { TICK } from '../lib/params.js';
import { Input } from '../lib/input.js';
import { WallFollow } from '../lib/follow.js';
import { HALF } from './arena.js';
import { createGame, tick, pace as linePace, tempoOf, thirst, wouldHold, CHAIN_TIME } from './game.js';
import { STROKES } from './strokes.js';
import { View } from './view.js';
import { Sound } from './sound.js';

const $ = (id) => document.getElementById(id), body = document.body, canvas = $('view');
const calmly = matchMedia('(prefers-reduced-motion: reduce)');
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem(`vermilion.${k}`)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem(`vermilion.${k}`, JSON.stringify(v)); } catch { /* not kept, then */ } } };
export const RANKS = [[0, 'Smudge'], [1500, 'Scribble'], [6000, 'Copyist'], [15000, 'Steady hand'], [40000, 'Calligrapher'], [100000, 'Master'], [250000, 'The brush itself']];
const rankOf = (s) => RANKS.findLast(([n]) => s >= n)[1];

let view, g, prev, best = store.get('best', 0), playing = false, last = performance.now(), left = 0, clock = 0, seen = store.get('seen', 0), shownScore = 0;
let look = { mouseSens: store.get('sens', 2.5), autoSprint: 1, padDeadzone: 0.15, padYaw: 240, padPitch: 200, padTurnBoost: 220, padTurnTime: 0.3, padCurve: 2, padInvert: 0 };
const input = new Input(canvas, () => look), sound = new Sound(), follow = new WallFollow();
sound.mute(store.get('muted', false));
const cam = { eye: 60, step: 0, dip: 0, tilt: 0, lean: [1, 0, 0], fov: 1, stride: 0, sway: [0, 0], swing: [0, 0], shake: 0 };
canvas.addEventListener('mousedown', (e) => { if (input.active && e.button === 0) input.grapple = true; }); // the library's input leaves the left button free

try { view = new View(canvas); } catch (e) { $('note').textContent = e.message; $('go').disabled = true; throw e; }

function begin() {
  g = createGame(); prev = [...g.player.pos]; left = 0; shownScore = 0; hinted = '';
  input.clearTaps(); input.yaw = 0; input.pitch = 0; follow.reset();
  Object.assign(cam, { eye: 60, step: 0, dip: 0, tilt: 0, fov: 1, shake: 0 });
  view.setArena(g.arena); view.setOffers(g.offers); plan(); kit(); $('pop').className = '';
}
let hinted = '', locks = 0;
delete input.actionOf.ControlLeft; // Ctrl+W closes the tab, and W is down all the time

// ---------------------------------------------------------------- start, pause, stop
function setPlaying(on) {
  playing = on; input.active = on; body.classList.toggle('menu', !on);
  if (on) { sound.start(); $('note').textContent = ''; } else { input.reset(); sound.update({ playing: false }); }
}
function play() {
  if (g.phase === 'over') begin();
  body.classList.remove('ended'); $('over').hidden = true; $('title').hidden = false; $('go').textContent = 'Carry on';
  canvas.focus();
  const free = () => {
    if (locks) { $('note').textContent = 'The browser needs a second before it hands the mouse back. Press the button again.'; return; } // Chrome's pause after Esc
    setPlaying(true); saying = 'Your browser kept the mouse, so turning stops at the edge of the window'; sayUntil = clock + 6; }; // some pages refuse to capture the mouse: play on anyway
  try { const p = canvas.requestPointerLock({ unadjustedMovement: true }); p?.catch(() => canvas.requestPointerLock()?.catch?.(free)); } catch { free(); }
}
document.addEventListener('pointerlockchange', () => { const on = document.pointerLockElement === canvas; if (on) locks++; if (on || g.phase !== 'over') setPlaying(on); });
$('go').onclick = $('again').onclick = play;
$('mute').onclick = () => mute();
function mute() { sound.mute(!sound.muted); store.set('muted', sound.muted); $('mute').textContent = sound.muted ? 'Sound off' : 'Sound on'; }
$('mute').textContent = sound.muted ? 'Sound off' : 'Sound on';
$('sens').value = look.mouseSens; $('sens').oninput = (e) => { look.mouseSens = +e.target.value; store.set('sens', look.mouseSens); };
$('save').onclick = () => $('sheet').toBlob((b) => { const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(b), download: `vermilion-${g.score}.png` }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); });
let ended = 0;
const rested = () => performance.now() - ended > 900; // you were probably mashing Space when the ink ran out
addEventListener('keydown', (e) => {
  if (e.repeat || e.metaKey || e.ctrlKey && e.code !== 'ControlLeft') return;
  if (e.code === 'KeyM') mute();
  else if (e.code === 'KeyR' && (playing || g.phase === 'over')) { const locked = document.pointerLockElement === canvas; begin(); if (locked) { over(false); setPlaying(true); } else play(); }
  else if (e.code === 'Escape' && playing) setPlaying(false);
  else if ((e.code === 'Space' || e.code === 'Enter') && g.phase === 'over' && rested()) { e.preventDefault(); const locked = document.pointerLockElement === canvas; if (locked) { begin(); over(false); setPlaying(true); } else play(); }
});
canvas.addEventListener('click', () => { if (g.phase === 'over' && rested()) { begin(); over(false); setPlaying(true); } });

function over(on) {
  body.classList.toggle('ended', on); $('over').hidden = !on; $('title').hidden = on;
  if (!on) return;
  ended = performance.now(); setPlaying(false);
  const s = g.stats, record = g.score > best, next = RANKS.find(([n]) => n > g.score);
  $('rank').textContent = rankOf(g.score); $('final').textContent = g.score.toLocaleString();
  $('verdict').textContent = [record ? (best ? `New best, up from ${best.toLocaleString()}.` : 'Your first page.') : `Your best is ${best.toLocaleString()}.`, next ? `${(next[0] - g.score).toLocaleString()} more for ${next[1]}.` : ''].join(' ');
  $('facts').replaceChildren(...[['Page', g.page], ['Time', `${Math.floor(s.time / 60)}:${String(Math.floor(s.time % 60)).padStart(2, '0')}`], ['Caught', s.sealed], ['Biggest circle', s.best], ['Longest chain', `\u00d7${s.bestChain}`], ['Fastest circle', `speed \u00d7${s.tempo || 1}`], ['Hits taken', s.touches]].flatMap(([k, v]) => [Object.assign(document.createElement('dt'), { textContent: k }), Object.assign(document.createElement('dd'), { textContent: v })]));
  if (record) { best = g.score; store.set('best', best); }
  const c = $('sheet').getContext('2d'), W = 1024; c.fillStyle = '#f8f2e2'; c.fillRect(0, 0, W, W); c.globalAlpha = 0.22; c.drawImage(mapBase, 0, 0, W, W); c.globalAlpha = 1; c.drawImage(view.paint, 0, 0, W, W);
  c.fillStyle = '#d42a14'; c.fillRect(W - 92, W - 92, 58, 58); c.fillStyle = '#f8f2e2'; c.font = '700 34px Georgia, serif'; c.textAlign = 'center'; c.fillText('V', W - 63, W - 51); c.fillStyle = '#17151a'; c.font = '26px Georgia, serif'; c.textAlign = 'right'; c.fillText(g.score.toLocaleString(), W - 108, W - 46);
  seen = Math.max(seen, g.page); store.set('seen', seen);
}

// ---------------------------------------------------------------- words
let popAt, pageAt = 0;
function pop(big, small = '') { const p = $('pop'); p.textContent = big; if (small) p.append(Object.assign(document.createElement('small'), { textContent: small })); p.className = ''; void p.offsetWidth; p.className = 'show'; clearTimeout(popAt); popAt = setTimeout(() => { p.className = ''; }, 1500); }
const LINES = { rubber: 'Blue ones rub out your line', big: 'Fit all of the big one inside', hopper: 'Purple ones crouch, then jump at you', fish: 'A goldfish! It swims away from you' };
const met = new Set();
function hint() {
  const s = g.stats; let t = '';
  if (g.phase === 'pick' && !g.page) t = g.line.length > 25 ? 'Now cross your own red line to close the circle' : 'Run a circle round the scroll you want';
  else if (g.phase === 'pick') t = `Circle a scroll. A bigger circle can take two. ${Math.ceil(g.pickLeft)}`;
  else if (g.page === 1 && !s.circles) t = 'They follow you. Run round them and cross your line';
  else if (g.page === 1 && hold >= 5) t = 'Now close it: cross your line, or catch its tail';
  else if (g.page === 1 && s.circles && s.best < 4 && s.time < 40) t = 'Let more bunch up first. Bigger catches pay far more';
  else if (seen < 4 && g.page === 2 && clock - pageAt < 14 && s.tempo < 3) t = 'Faster scores double: hold Shift, tap Space as you land';
  else if (sayUntil > clock) t = saying;
  if (!document.pointerLockElement && sayUntil > clock && saying.startsWith('Your')) t = saying;
  if (t !== hinted) { hinted = t; $('hint').textContent = t; }
}
let saying = '', sayUntil = 0;
function kit() { $('kit').replaceChildren(...Object.entries(g.strokes).map(([k, n]) => { const li = document.createElement('li'); li.append(`${STROKES[k].short} `, Object.assign(document.createElement('b'), { textContent: '\u25cf'.repeat(n) })); return li; })); }

function happen(e) {
  sound.event(e, g);
  if (e.type === 'land') cam.dip = Math.min(9, e.fall / 95);
  if (e.type === 'seal') { view.seal(e); cam.swing[0] -= 5; cam.swing[1] += 3; if (e.n) pop(`+${e.points.toLocaleString()}`, [`${e.n} caught`, e.tempo > 1 && `speed \u00d7${e.tempo}`, e.chain > 1 && `chain \u00d7${e.chain}`].filter(Boolean).join(', ')); }
  if (e.type === 'stroke') { pop(STROKES[e.id].short, STROKES[e.id].notes[e.level - 1]); kit(); }
  if (e.type === 'offer') view.setOffers(g.offers);
  if (e.type === 'touch') { cam.shake = calmly.matches ? 0 : 1; view.splat(e.x, e.z, 70, '#17151a'); view.drops(e.x, 40, e.z, [0.075, 0.07, 0.085], 24); $('ink').className = ''; void $('ink').offsetWidth; $('ink').className = 'spill'; pop('', 'Hit! Ink spilled, line and chain lost'); }
  if (e.type === 'splat') { view.splat(e.x, e.z, 26, '#2a272e', 0.45); view.drops(e.x, 8, e.z, [0.075, 0.07, 0.085], 5, 130, 3.5); if (LINES[e.kind] && !met.has(e.kind)) { met.add(e.kind); saying = LINES[e.kind]; sayUntil = clock + 6; } }
  if (e.type === 'rub') { view.drops(e.x, 20, e.z, [0.86, 0.16, 0.09], 14, 200); pop('', 'Line rubbed out'); }
  if (e.type === 'page') pageAt = clock;
  if (e.type === 'turned') pop(`Page ${e.page} done`);
  if (e.type === 'over') over(true);
}

function simulate() {
  prev = [...g.player.pos];
  tick(g, input.sample());
  const p = g.player;
  if (p.stepOffset) cam.step -= p.stepOffset;
  follow.bend(p.wallTurn);
  for (const e of [...p.events, ...g.events]) happen(e);
  if (g.tick % 14 === 0) { const b = g.blots[(g.tick / 14 | 0) % (g.blots.length || 1)]; if (b && b.wait <= 0 && b.kind !== 'fish') view.splat(b.x, b.z, b.r * 0.3, '#3b3840', 0.16); }
}

// ---------------------------------------------------------------- map
const mapBase = Object.assign(document.createElement('canvas'), { width: 1024, height: 1024 }), map = $('map').getContext('2d');
const MAPK = 1024 / ((HALF + 100) * 2);
function plan() { const c = mapBase.getContext('2d'); c.clearRect(0, 0, 1024, 1024); for (const b of g.arena.brushes) { if (b.kind === 'floor') continue; const top = b.faces.find((f) => f.n[1] > 0.7); c.fillStyle = b.kind === 'wall' ? '#17151a' : b.kind === 'beam' ? 'rgba(23,21,26,.35)' : 'rgba(23,21,26,.24)'; c.beginPath(); for (const p of top.pts) c.lineTo((p[0] + HALF + 100) * MAPK, (p[2] + HALF + 100) * MAPK); c.fill(); } }
const COLORS = { drip: '#17151a', big: '#17151a', rubber: '#2f5aa8', hopper: '#7b2a7b', fish: '#d59412' };
function drawMap(pos, hold) {
  const S = 380, k = S / 2 / 1000; map.setTransform(1, 0, 0, 1, 0, 0); map.fillStyle = '#f6efdd'; map.fillRect(0, 0, S, S);
  map.translate(S / 2, S / 2); map.rotate(input.yaw); map.scale(k, k); map.translate(-pos[0], -pos[2]);
  map.drawImage(view.paint, -HALF - 100, -HALF - 100, (HALF + 100) * 2, (HALF + 100) * 2); map.drawImage(mapBase, -HALF - 100, -HALF - 100, (HALF + 100) * 2, (HALF + 100) * 2);
  if (g.line.length) { map.beginPath(); for (const p of g.line) map.lineTo(p.x, p.z); map.lineTo(pos[0], pos[2]); if (hold) { map.fillStyle = 'rgba(212,42,20,.25)'; map.fill('nonzero'); } map.strokeStyle = '#d42a14'; map.lineWidth = 26; map.lineJoin = 'round'; map.stroke(); }
  for (const b of g.blots) { map.globalAlpha = b.wait > 0 ? 0.35 : 1; map.fillStyle = COLORS[b.kind]; map.beginPath(); map.arc(b.x, b.z, Math.max(30, b.r), 0, 7); map.fill(); } map.globalAlpha = 1;
  if (g.phase === 'pick') for (const o of g.offers) { map.fillStyle = '#d42a14'; const d = Math.hypot(o.x - pos[0], o.z - pos[2]), f = Math.min(1, 900 / d); map.fillRect(pos[0] + (o.x - pos[0]) * f - 34, pos[2] + (o.z - pos[2]) * f - 48, 68, 96); }
  map.setTransform(1, 0, 0, 1, S / 2, S / 2); map.fillStyle = '#17151a'; map.strokeStyle = '#f6efdd'; map.lineWidth = 4; map.beginPath(); map.moveTo(0, -17); map.lineTo(12, 13); map.lineTo(0, 7); map.lineTo(-12, 13); map.closePath(); map.stroke(); map.fill();
}

/** Marks round the crosshair for blots about to reach you from where you can't see them. */
const ring = $('near').getContext('2d');
function threats(pos) {
  ring.clearRect(0, 0, 300, 300); if (!playing || g.phase !== 'play') return;
  for (const b of g.blots) {
    if (b.wait > 0 || b.kind === 'fish') continue;
    const dx = b.x - pos[0], dz = b.z - pos[2], gap = Math.hypot(dx, dz) - b.r, a = Math.atan2(-dx, -dz) - input.yaw, off = Math.abs(Math.atan2(Math.sin(a), Math.cos(a)));
    if (gap > 170 || off < 0.75) continue;
    const near = 1 - Math.max(0, gap - 30) / 140; ring.globalAlpha = 0.25 + 0.75 * near; ring.strokeStyle = near > 0.6 ? '#d42a14' : '#17151a'; ring.lineWidth = 5 + 9 * near; ring.beginPath(); ring.arc(150, 150, 120, -Math.PI / 2 - a - 0.13, -Math.PI / 2 - a + 0.13); ring.stroke();
  }
}

// ---------------------------------------------------------------- every frame
let text = {}; const put = (id, v) => { if (text[id] !== v) { text[id] = v; $(id).textContent = v; } };
let frames = 0, hold = 0, tempo = 1;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.max(0, Math.min(0.1, (now - last) / 1000)); last = now; clock += dt; frames++;
  if (input.pollPad(dt)) { if (playing) setPlaying(false); else { if (g.phase === 'over') { begin(); over(false); } setPlaying(true); } }
  if (playing) { left += dt; while (left >= TICK && playing) { simulate(); left -= TICK; } }
  const a = playing ? left / TICK : 1, p = g.player, P = g.params, pos = prev.map((v, i) => v + (p.pos[i] - v) * a), ease = (r) => 1 - Math.exp(-r * dt), speed = Math.hypot(p.vel[0], p.vel[2]);
  if (playing) input.yaw += follow.step(dt);
  cam.eye += (eyeHeight(p) - cam.eye) * ease(16); cam.step *= 1 - ease(14); cam.dip *= 1 - ease(9); cam.shake *= 1 - ease(7);
  const pace = playing && ((p.grounded && !p.sliding) || p.wall) ? speed : 0, before = Math.floor(cam.stride); cam.stride += pace * dt / 95; if (Math.floor(cam.stride) !== before) sound.step(!!p.wall);
  const soon = p.wall ? null : predictWall(p, P, g.arena.world), lean = p.wall ? 1 : soon?.closeness ?? 0; if (lean) cam.lean = p.wall?.normal ?? soon.normal;
  cam.tilt += (lean * (calmly.matches ? 0.05 : 0.24) - cam.tilt) * ease(8); cam.fov += ((calmly.matches ? 1 : 1 + 0.1 * Math.min(1, Math.max(0, speed - 260) / 500)) - cam.fov) * ease(5);
  const bob = calmly.matches ? 0 : Math.min(1, pace / 260), r = rightVec(input.yaw), f = forwardVec(input.yaw, input.pitch), roll = Math.tan(cam.tilt * (r[0] * cam.lean[0] + r[2] * cam.lean[2]) + (calmly.matches ? 0 : cam.shake * 0.08 * Math.sin(now / 30)));
  const eye = [pos[0], pos[1] + cam.eye + cam.step - cam.dip - Math.abs(Math.cos(cam.stride * Math.PI)) * 1.5 * bob, pos[2]], up = [r[0] * roll, 1, r[2] * roll];
  cam.swing[0] *= 1 - ease(5); cam.swing[1] *= 1 - ease(5); cam.sway[0] += (cam.swing[0] + Math.sin(cam.stride * Math.PI) * 0.7 * bob - cam.sway[0]) * ease(12); cam.sway[1] += (cam.swing[1] - Math.min(1.6, Math.max(-1.6, p.vel[1] / 220)) - cam.sway[1]) * ease(10);
  if (frames % 4 === 0) { hold = playing ? wouldHold(g) : 0; tempo = playing ? tempoOf(linePace(g.line)) : 1; }
  const G = p.grapple; let rope = null;
  if (G) { const from = [0, 1, 2].map((i) => eye[i] + f[i] * 14 + r[i] * 5 - (i === 1 ? 6 : 0)), k = G.attachTick != null ? 1 : Math.min(1, (p.tick + a - G.startTick) / Math.max(1, G.travel)); rope = { from, to: [0, 1, 2].map((i) => from[i] + (G.point[i] - from[i]) * k), sag: G.attachTick != null ? Math.max(0, Math.min(60, (G.rope - Math.hypot(...G.point.map((v, i) => v - pos[i]))) * 0.4)) : 12 }; }
  view.calm = calmly.matches;
  view.draw(g, { eye, pos, forward: f, up, fov: 100 * cam.fov, sway: cam.sway, full: g.ink / 30, hold, rope, noHand: !playing }, clock, dt);
  drawMap(pos, hold); threats(pos);

  if (shownScore !== g.score) shownScore = Math.abs(g.score - shownScore) < 9 ? g.score : shownScore + (g.score - shownScore) * ease(9);
  put('score', Math.round(shownScore).toLocaleString());
  $('chain').className = g.chain ? 'on' : ''; if (g.chain) { $('chain').firstChild.textContent = `Next \u00d7${g.chain + 1}`; $('chain').querySelector('s').style.transform = `scaleX(${Math.max(0, g.chainLeft / CHAIN_TIME)})`; }
  const secs = g.ink / thirst(Math.max(1, g.page)), low = secs < 12 && g.phase === 'play'; $('ink-bar').firstElementChild.style.transform = `scaleX(${g.ink / g.rules.inkMax})`; $('ink').classList.toggle('low', low); put('ink-text', g.phase === 'pick' ? 'Ink is still' : `${Math.ceil(secs)} seconds of ink`);
  $('dry').style.opacity = g.phase === 'over' ? 0 : Math.max(0, 1 - secs / 14) * 0.9;
  put('page', g.page ? `Page ${g.page}` : 'Pick a stroke'); $('need').style.visibility = g.phase === 'play' ? 'visible' : 'hidden'; $('need').firstElementChild.style.transform = `scaleX(${Math.min(1, g.got / (g.need || 1))})`;
  put('hold', hold ? `${hold} inside` : ''); put('tempo', `speed \u00d7${tempo}`); $('speed').className = tempo > 1 ? 'fast' : ''; $('cross').className = P.grapple && !G && aimGrapple(p, input.yaw, input.pitch, P, g.arena.world) ? 'hook' : '';
  $('speed').firstElementChild.textContent = Math.round(speed); hint();
  sound.update({ speed: Math.hypot(...p.vel), sliding: p.sliding && p.grounded, playing, page: g.page, chain: g.chain, dry: low });
}
begin(); setPlaying(false); if (best) $('best').textContent = `Best ${best.toLocaleString()}, ${rankOf(best)}`;
window.vermilion = { get g() { return g; }, input, view, sound, cam, get frames() { return frames; } }; // for looking, in tests
requestAnimationFrame(frame);
