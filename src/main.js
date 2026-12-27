import { HU_TO_KMH, TICK, PERSONAL_KEYS } from './params.js';
import { add, cross, len2, norm, sub } from './world.js';
import { buildLevel } from './level.js';
import { WHIP, ropeMesh } from './rope.js';
import { controls, grappleKey, padStatus } from './controls.js';
import { COURSE_RULES, buildCourse } from './course.js';
import { createRace, updateRace } from './race.js';
import { beats, challengeLink, challengeText, readChallenge } from './challenge.js';
import { createTape, doing, ghostAt, medal, nextMedal, openRecords } from './records.js';
import { pads, panel, text } from './neon.js';
import { ghostMesh } from './ghost.js';
import { aimGrapple, climbZone, createPlayer, eyeHeight, forwardVec, predictWall, rightVec, stateName, step } from './movement.js';
import { Input, PADS } from './input.js';
import { HidPads } from './hidpad.js';
import { FLARE, boostMesh } from './boost.js';
import { WallFollow } from './follow.js';
import { GrappleAssist, targetAim } from './aim.js';
import { Renderer } from './render.js';
import { Sound } from './audio.js';
import { buildPanel, loadParams } from './panel.js';

const $ = (id) => document.getElementById(id);
const tuned = loadParams(); // the panel's values
const practice = buildLevel(), course = buildCourse();
let world = practice, race = null; // race: set while you're on the speed course

// The course has one set of rules, so times mean something. Look and sound settings are always yours.
const PERSONAL = PERSONAL_KEYS.filter((k) => k !== 'timeScale');
let P = tuned;
const pickRules = () => { P = race && !$('own-rules').checked ? { ...COURSE_RULES, ...Object.fromEntries(PERSONAL.map((k) => [k, tuned[k]])) } : tuned; };
const canvas = $('view');
const renderer = new Renderer(canvas, world);
const input = new Input(canvas, () => P);
const sound = new Sound();
buildPanel($('panel'), tuned);

let player, prev, station = 0, accumulator = 0, last = performance.now();
let trail = [], showTrail = true, peak = 0;
let flare = null; // the last Mantle Boost's light: { tick, vel, path }
const history = []; // { speed, mark } per tick, for the graph
const HISTORY = 480;
const cam = { eye: 60, tilt: 0, tiltNormal: [1, 0, 0], step: 0, fov: 1, dip: 0, stride: 0, bob: 0 };
const follow = new WallFollow();
let rope = null; // the grapple as drawn, which outlives the real one while it whips back
const run = { startTick: null, best: null };

/** Put the player somewhere, standing still. */
function place(st) {
  player = createPlayer(st.pos);
  prev = [...player.pos];
  input.clearTaps(); input.yaw = st.yaw; input.pitch = 0;
  Object.assign(cam, { eye: 60, tilt: 0, step: 0, fov: 1, dip: 0 }); follow.reset();
  trail = []; rope = flare = null;
}

function setWorld(next) {
  if (world === next) return;
  world = next;
  renderer.setWorld(world);
  document.body.classList.toggle('neon', world.look === 'neon');
}

/** Go to a practice station. */
function respawn(i = station) {
  station = i; race = null;
  setWorld(practice); pickRules();
  place(practice.stations[i]);
  history.length = 0; peak = 0; run.startTick = null;
  $('tip').textContent = ''; flash('');
  $('station').textContent = `${i + 1}  ${practice.stations[i].name}`;
  $('timer').textContent = '';
}

/** Start the speed course from the beginning. */
function startCourse() {
  setWorld(course);
  race = createRace(course.course); ranked = true; tape = createTape();
  pickRules();
  place(course.course.start);
  history.length = 0; peak = 0;
  $('tip').textContent = '';
  $('station').textContent = 'Speed course';
  $('timer').textContent = ''; flash('');
}
const restart = () => (race ? startCourse() : respawn());

let store = null;
try { store = localStorage; } catch { /* blocked: laps last until you leave */ }
const records = openRecords(store ?? { getItem: () => null, setItem() {} }, course.course.version, course.course.sections.length);
let ranked = true, tape = createTape(), lastLap = null, showGhost = true;
const signed = (t) => `${t < 0 ? '-' : '+'}${Math.abs(t).toFixed(2)}`;

/** A message near the top for a couple of seconds. */
let flashTimer;
function flash(title, note = '', good = false) {
  clearTimeout(flashTimer);
  $('split').textContent = title; $('split').classList.toggle('good', good);
  if (note) $('split').append(Object.assign(document.createElement('small'), { textContent: note }));
  if (title) flashTimer = setTimeout(() => { $('split').textContent = ''; }, 2600);
}

function showBoard() {
  const { best, laps } = records, next = nextMedal(best?.time ?? null);
  $('goal').textContent = next ? `Next: ${next[0].toLowerCase()}, under ${next[1]} seconds. Kept in this browser only.` : 'You have gold. Now beat yourself. Kept in this browser only.';
  $('share').hidden = !best;
  $('board').replaceChildren(...laps.map((l, i) => {
    const li = document.createElement('li');
    li.append(...[`${i + 1}`, l.time.toFixed(3), medal(l.time) ?? '', `${l.falls} fall${l.falls === 1 ? '' : 's'}, ${new Date(l.when).toLocaleDateString()}`].map((t) => Object.assign(document.createElement('span'), { textContent: t })));
    return li;
  }));
}
showBoard();

// Somebody's time to beat, if you came by their link.
const dare = readChallenge(location.search, course.course.version), target = dare?.current ? dare.time : null;
function showDare() {
  if (!dare) return;
  const won = target !== null && records.best && beats(records.best.time, target);
  $('dare').hidden = false;
  $('dare').textContent = !dare.current ? `Your friend's ${dare.time.toFixed(3)} was set on a different version of the course, so it can't be compared.`
    : won ? `You beat ${target.toFixed(3)} with ${records.best.time.toFixed(3)}. Send yours back.` : `Time to beat: ${target.toFixed(3)} seconds`;
}
showDare();

/** Copy your best time and a link that dares someone to beat it. */
async function copyTime() {
  const best = records.best?.time;
  if (!best) return flash('No time to copy yet', 'Finish a lap first');
  const words = challengeText(best, challengeLink(best, course.course.version, location));
  let ok = true;
  try { await navigator.clipboard.writeText(words); } catch { ok = false; }
  if (ok) { $('copied').textContent = `Copied ${best.toFixed(3)} and a link`; flash('Copied', `${best.toFixed(3)} and a link to beat it`, true); }
  else { $('copied').textContent = words; flash('The browser blocked copying', 'Pause to see the text and copy it yourself'); } // selectable there
}

const cleared = new Set(); // sections you've got past this visit: no more tips there
function courseEvents(from) {
  const best = records.best, events = updateRace(race, from, player), done = tape.lap;
  if (race.section >= 0) tape.record(race.time, player.pos, race.began, { yaw: input.yaw, doing: doing(player, input.yaw), hook: player.grapple?.point });
  if (P === tuned) ranked = false; // your own values: play all you like, but it doesn't go on the board
  for (const e of events) {
    let good = false;
    if (e.type === 'section') {
      cleared.add(e.section - 1);
      const mine = race.splits.reduce((a, b) => a + b, 0), gap = best && mine - best.splits.slice(0, e.section).reduce((a, b) => a + b, 0);
      good = best !== null && gap < 0;
      if (best) flash(signed(gap), `${race.course.sections[e.section - 1].name} ${race.splits.at(-1).toFixed(2)}`, good);
    }
    if (e.type === 'ring') flash('Through the ring!', '', true);
    if (e.type === 'lap') {
      cleared.add(race.course.sections.length - 1);
      lastLap = e.time; good = ranked && (!best || e.time < best.time);
      const won = medal(e.time), note = [ranked ? won && `${won} medal` : 'Your own values, so not on the board', best && `${signed(e.time - best.time)} to your best`, ranked && target !== null && (beats(e.time, target) ? `You beat ${target.toFixed(3)}` : `${signed(e.time - target)} to the time to beat`), good && 'L copies a link'].filter(Boolean).join('. ');
      flash(`${good && best ? 'New best! ' : ''}${e.time.toFixed(3)}`, note, good);
      if (ranked) { records.add({ time: e.time, splits: e.splits, falls: e.falls, when: Date.now() }, done); showBoard(); showDare(); }
      ranked = P !== tuned; // each lap is judged on its own
      console.info(`Lap ${e.lap}: ${e.time.toFixed(2)} s, ${e.falls} falls, sections ${e.splits.map((t) => t.toFixed(2)).join(' ')}`);
    }
    sound.race(e.type, good);
    if (e.type === 'fall') { place(e.spawn); return; }
  }
  const at = race.course.sections[race.section];
  $('tip').textContent = at && !cleared.has(race.section) ? at.tip.replace('{grapple}', grappleKey(input.device, input.padLayout, input.padName, input.padKind)) : '';
  $('station').textContent = at ? `${race.section + 1}/${race.course.sections.length}  ${at.name}` : 'Speed course: the clock starts at the line';
  $('timer').textContent = [at && race.time.toFixed(2), records.best && `Best ${records.best.time.toFixed(2)}`].filter(Boolean).join('   ');
}

// ------------------------------------------------------------ pause / play
function setActive(on) {
  input.active = on;
  if (on) $('lock-note').textContent = '';
  document.body.classList.toggle('paused', !on);
  if (on) sound.start(); else { input.reset(); sound.quiet(); }
}
// Pointer lock can be refused (some embeds, or a quick re-lock after Esc). Say so rather than look broken.
const lockFailed = () => { $('lock-note').textContent = 'The browser did not release the mouse to the game. Wait a second and click Play again.'; };
function play() {
  $('lock-note').textContent = '';
  canvas.focus();
  try { canvas.requestPointerLock({ unadjustedMovement: true })?.catch(() => canvas.requestPointerLock()?.catch?.(lockFailed)); }
  catch { lockFailed(); }
}
$('play').onclick = play;
canvas.onclick = () => { if (document.pointerLockElement !== canvas) play(); };
const pause = () => { if (document.pointerLockElement) document.exitPointerLock(); setActive(false); };
document.addEventListener('pointerlockchange', () => setActive(document.pointerLockElement === canvas));
$('stations').append(...world.stations.map((s, i) => {
  const b = document.createElement('button');
  b.type = 'button'; b.textContent = `${i + 1}  ${s.name}`;
  b.onclick = () => { respawn(i); play(); };
  return b;
}));
$('copy').onclick = copyTime;
$('course').onclick = () => { startCourse(); play(); };
$('own-rules').onchange = () => { if (race) startCourse(); };
$('layout').append(...Object.keys(PADS).map((n) => new Option(n, n)));
// Controllers. Most connect by themselves; two need permission first. See hidpad.js
if (navigator.hid) input.hid = new HidPads(navigator.hid);
$('pad-steam').hidden = !input.hid; $('pad-steam-no').hidden = !!input.hid;
$('pad-connect').onclick = () => { $('pad-help').hidden = !$('pad-help').hidden; };
for (const kind of ['steam', 'elite']) $(`pad-${kind}`).onclick = (e) => { e.target.blur(); input.hid.connect(kind); }; // blur: the Steam Controller's A can act as Enter until it's connected
let padShown = '';
function showPad() {
  const { label, on, paddle } = padStatus(input.padName, input.hid), problem = input.hid?.tried === (on ? 'elite' : 'steam') ? input.hid.problem : '', open = !$('pad-help').hidden;
  const key = [label, paddle, problem, open, input.padOdd].join();
  if (key === padShown) return;
  padShown = key;
  $('pad-status').textContent = on ? `✓ ${label}` : label;
  $('pad-status').classList.toggle('on', on);
  $('pad-connect').hidden = !!label;
  if (label) $('pad-help').hidden = true;
  $('pad-connect').setAttribute('aria-expanded', !$('pad-help').hidden);
  $('pad-any').textContent = input.padOdd ? "Your browser can see a controller but doesn't know its buttons. Try Chrome or Edge, or another cable." : 'Press any button on your controller. Most connect by themselves.';
  $('pad-paddle').hidden = !paddle;
  $('pad-problem').hidden = !problem || !(paddle || open);
  $('pad-why').textContent = problem;
  $('pad-mac').hidden = !/Mac/.test(navigator.userAgent);
}
$('layout').onchange = (e) => { input.padLayout = e.target.value; };
addEventListener('keydown', (e) => {
  if (!input.active || e.repeat) return;
  if (e.code === 'Escape') pause(); // started with a controller there is no pointer lock, so the browser doesn't do this
  else if (e.code === 'KeyR') restart();
  else if (e.code === 'Digit0') startCourse();
  else if (e.code === 'KeyT') showTrail = !showTrail;
  else if (e.code === 'KeyG') showGhost = !showGhost;
  else if (e.code === 'KeyL') copyTime();
  else if (/^Digit[1-8]$/.test(e.code)) respawn(+e.code.at(-1) - 1);
});

// ------------------------------------------------------------ feedback
const TEXT = {
  slide: (e) => (e.boost > 0.5 ? `Slide boost +${e.boost.toFixed(0)}` : 'Slide, no boost'),
  'wall kick': (e) => `Wall kick, ${e.ticks} tick${e.ticks > 1 ? 's' : ''}: ${e.gain >= 0 ? '+' : ''}${e.gain.toFixed(0)}`,
  'wall jump': (e) => `Wall jump after ${(e.ticks * TICK).toFixed(2)} s: ${e.gain >= 0 ? '+' : ''}${e.gain.toFixed(0)}`,
  'wall bounce': (e) => `Wall bounce at ${e.height.toFixed(0)}: rises ${e.rise.toFixed(0)}`,
  'mini-bounce': (e) => (e.kick ? 'Crouch kick' : `Mini-bounce at ${e.height.toFixed(0)}. Green zone starts at ${P.bounceLow}`),
  'wall push': (e) => (P.wallBounce ? `Wall push at ${e.height.toFixed(0)}. Green zone ends at ${P.bounceHigh}` : 'Wall push'),
  'mantle boost': (e) => `Mantle boost! ${e.speed.toFixed(0)} hu/s`,
  superglide: (e) => `Superglide! ${e.speed.toFixed(0)} hu/s`,
  'superglide miss': (e) => (P.mantleJump && P.mantleBoost && /early/.test(e.why) ? 'Too early to boost. Jump in the green' : `No superglide: ${e.why}`),
  climb: () => 'Climb',
  lurch: (e) => `Lurch ${e.turn.toFixed(0)}°`,
  hop: () => 'Hop', 'slide jump': () => 'Slide jump', 'double jump': () => 'Double jump', mantle: () => 'Mantle',
  'grapple miss': () => 'Grapple out of range', release: (e) => `Grapple release at ${e.speed.toFixed(0)}`,
};
function report(e, mantling) {
  if (e.type === 'land') cam.dip = Math.min(10, e.fall / 90);
  sound.event(e);
  const text = mantling && e.type === 'jump' ? 'Mantle jump' : TEXT[e.type]?.(e);
  if (!text) return null;
  const li = document.createElement('li');
  li.textContent = text;
  $('feed').prepend(li);
  while ($('feed').children.length > 6) $('feed').lastChild.remove();
  setTimeout(() => li.remove(), 4000);
  return e.type;
}

function courseTimer() {
  const c = practice.course, [x, , z] = player.pos;
  if (station !== 6 || Math.abs(x - c.x) > 600) return;
  if (run.startTick === null && z < c.startZ && z > c.finishZ) run.startTick = player.tick;
  if (run.startTick === null || run.startTick < 0) return;
  const t = (player.tick - run.startTick) * TICK;
  if (z < c.finishZ && player.grounded) {
    if (run.best === null || t < run.best) run.best = t;
    run.startTick = -1;
    $('timer').textContent = `Finished in ${t.toFixed(2)} s. Best ${run.best.toFixed(2)} s. R to retry`;
  } else $('timer').textContent = `${t.toFixed(2)} s${run.best ? `  best ${run.best.toFixed(2)}` : ''}`;
}

// ------------------------------------------------------------ simulate and draw
const assist = new GrappleAssist();
function simulate() {
  prev = [...player.pos];
  const now = input.sample();
  if (race) assist.apply(player, now, race.course.targets, P, world);
  const mantling = !!player.mantle;
  step(player, now, P, world);
  if (player.stepOffset) cam.step -= player.stepOffset;
  follow.bend(player.wallTurn * P.wallFollow);
  let mark = null;
  for (const e of player.events) mark = report(e, mantling) ?? mark;
  if (player.events.some((e) => e.type === 'mantle boost')) flare = { tick: player.tick, vel: [...player.vel], path: [] };
  if (flare && (player.tick - flare.tick) * TICK > FLARE) flare = null;
  if (flare && !player.grounded) flare.path.push([...player.pos]);
  const speed = len2(player.vel);
  peak = Math.max(peak, speed);
  history.push({ speed, mark });
  if (history.length > HISTORY) history.shift();
  trail.push({ p: add(player.pos, [0, 2, 0]), speed });
  if (trail.length > (race ? 3600 : 1500)) trail.shift(); // on the course, long enough to meet your last lap
  if (race) return courseEvents(prev);
  courseTimer();
  if (player.pos[1] < world.killY) respawn();
}

const heat = (speed) => { const t = Math.min(1, speed / 900); return [0.15 + 0.8 * t, 0.35 + 0.15 * t - 0.2 * t * t, 0.75 - 0.65 * t]; };

const calm = matchMedia('(prefers-reduced-motion: reduce)'); // then the lights stay still
let glowTime = 0;

const WHITE = [0.9, 1, 1], ICE = [0.25, 0.75, 1], METAL = { Gold: [1, 0.78, 0.2], Silver: [0.8, 0.88, 0.95], Bronze: [0.95, 0.5, 0.22] };
/** Everything on the course that's made of light: the panel over the line, names of sections, pads, rings, the ghost. */
function lights(out, eye, alpha) {
  const { sections, pads: list } = race.course, first = sections[0].at, best = records.best?.time ?? null, next = nextMedal(best), t = calm.matches ? 0 : glowTime;
  const running = race.section >= 0, bob = 4 * Math.sin(t * 1.4);
  panel(out, {
    at: [first[0], first[1] + 260 + bob, first[2]], yaw: 0, width: 470, height: 232, color: ICE,
    rows: [
      { text: running ? race.time.toFixed(2) : 'Ready', size: 62, color: WHITE },
      { text: `Best ${best?.toFixed(2) ?? '--.--'}`, size: 28, color: best ? METAL[medal(best)] ?? ICE : ICE },
      lastLap ? { text: `Last ${lastLap.toFixed(2)}`, size: 22, color: ICE } : { text: 'Cross to start', size: 22, color: ICE },
      target !== null && !(best && beats(best, target)) ? { text: `Beat ${target.toFixed(3)}`, size: 28, color: [1, 0.3, 0.75] }
        : next ? { text: `${next[0]} ${next[1].toFixed(2)}`, size: 22, color: METAL[next[0]] } : { text: 'Beat yourself', size: 22, color: METAL.Gold },
    ],
  });
  sections.forEach((s, i) => {
    const d = sub(s.at, eye), f = forwardVec(s.yaw), ahead = d[0] * f[0] + d[2] * f[2];
    if (i && ahead > 0 && Math.hypot(...d) < 1800) text(out, `${i + 1}/${sections.length} ${s.name}`, add(s.at, [0, 250, 0]), s.yaw, 30, ICE);
  });
  pads(out, list, t);
  const then = showGhost && running && records.ghost && ghostAt(records.ghost, race.time - (1 - alpha) * TICK);
  if (then) ghostMesh(out, then, eye, calm.matches);
}
function render(alpha, dt) {
  const pos = prev.map((v, i) => v + (player.pos[i] - v) * alpha);
  const ease = (rate) => 1 - Math.exp(-rate * dt);
  cam.eye += (eyeHeight(player) - cam.eye) * ease(16);
  cam.step *= 1 - ease(14);
  input.yaw += follow.step(dt);
  cam.dip *= 1 - ease(9);
  // Footsteps drive both the bob and the step sound: one stride per 95 hu.
  const pace = input.active && player.grounded && !player.sliding ? len2(player.vel) : 0;
  const wallPace = input.active && player.wall ? len2(player.vel) : 0;
  const before = Math.floor(cam.stride);
  cam.stride += (pace + wallPace) * dt * P.timeScale / 95;
  if (Math.floor(cam.stride) !== before) sound.step(!!player.wall);
  cam.bob += (Math.min(1, pace / 260) * P.viewBob - cam.bob) * ease(8);
  sound.update(P.volume, input.active ? Math.hypot(...player.vel) : 0, input.active && player.sliding && player.grounded);

  const slideFov = player.sliding ? P.slideFov : 1;
  cam.fov += (slideFov - cam.fov) * ease(10);

  // Lean away from a wall, starting just before contact.
  const soon = player.wall ? null : predictWall(player, P, world);
  const lean = player.wall ? 1 : soon ? soon.closeness : 0;
  if (lean) cam.tiltNormal = player.wall?.normal ?? soon.normal;
  cam.tilt += (lean * P.wallTilt * Math.PI / 180 - cam.tilt) * ease(8);

  const eye = add(pos, [0, cam.eye + cam.step - cam.dip - Math.abs(Math.cos(cam.stride * Math.PI)) * 1.6 * cam.bob, 0]);
  const forward = forwardVec(input.yaw, input.pitch);
  // Only the sideways part of the lean, so facing the wall doesn't pitch the view.
  const r = rightVec(input.yaw), sideways = r[0] * cam.tiltNormal[0] + r[2] * cam.tiltNormal[2];
  const up = norm(add([0, 1, 0], r, Math.tan(cam.tilt * sideways)));

  const lines = [], ribbon = [];
  if (showTrail && race) { // a low wall of light, fading with age
    const quad = (a, b, k) => {
      const c = [0.1 + 0.2 * k, 0.75 * k + 0.1, 0.9 * k + 0.1], hi = [0, 9, 0], v = (p) => ribbon.push(p[0], p[1], p[2], c[0], c[1], c[2]);
      const a2 = add(a, hi), b2 = add(b, hi);
      v(a); v(b); v(b2); v(a); v(b2); v(a2);
    };
    // Counted from a fixed tick, so the pieces don't crawl as old ones drop off.
    for (let i = 4 - player.tick % 4 + 4; i < trail.length - 10; i += 4) quad(trail[i - 4].p, trail[i].p, 0.25 + 0.75 * i / trail.length);
  } else if (showTrail) for (let i = 1; i < trail.length - 6; i++)
    lines.push(...trail[i - 1].p, ...heat(trail[i - 1].speed), ...trail[i].p, ...heat(trail[i].speed));
  if (race) lights(ribbon, eye, alpha);
  if (flare) ribbon.push(...boostMesh({ ...flare, age: (player.tick + alpha - flare.tick) * TICK, still: calm.matches, fade: race ? undefined : [0.8, 0.85, 0.88] }));
  // Grapple targets: a ring and dot facing you. They close up and brighten when a grapple would catch there.
  if (!player.grapple) for (const point of race?.course.targets ?? []) {
    const on = !!targetAim(player, point, input.yaw, input.pitch, P, world), at = add(point, norm(sub(eye, point)), 40); // clear of the beam
    const gap = sub(at, eye), dist = Math.hypot(...gap);
    const size = Math.max(22, dist * 0.045) * (on ? 0.8 : 1 + 0.12 * Math.sin(glowTime * 5));
    const side = norm([-gap[2], 0, gap[0]]), rise = norm(cross(side, gap)), c = on ? [1, 1, 1] : [1, 0.62, 0.12];
    const spot = (a, k) => add(add(at, side, Math.cos(a) * size * k), rise, Math.sin(a) * size * k);
    for (let i = 0; i < 28; i++) {
      const a = i / 28 * 2 * Math.PI, b = (i + 1) / 28 * 2 * Math.PI;
      for (const p of [spot(a, 1), spot(b, 1), spot(b, 0.8), spot(a, 1), spot(b, 0.8), spot(a, 0.8), at, spot(a, 0.25), spot(b, 0.25)]) ribbon.push(...p, ...c);
    }
  }
  const now = player.tick + alpha, g = player.grapple;
  if (g) rope = { ...g, end: null, seen: now };
  else if (rope && rope.end === null) rope.end = now;
  if (rope && (now < rope.startTick || (rope.end !== null && (now - rope.end) * TICK > WHIP))) rope = null;
  if (rope) {
    const bit = rope.attachTick, since = (t) => (now - t) * TICK, last = rope.end ?? now;
    ribbon.push(...ropeMesh({
      eye, hand: add(add(add(eye, r, -13), up, -15), forward, 12), point: rope.point, look: world.look ?? 'day', still: calm.matches,
      age: since(rope.startTick), fly: rope.travel * TICK, held: bit === null || rope.end !== null ? null : since(bit),
      back: rope.end === null ? null : since(rope.end), reach: bit !== null ? 1 : Math.min(1, (last - rope.startTick) / Math.max(1, rope.travel)),
      slack: g && bit !== null && P.grappleSpring > 0 ? g.rope - Math.hypot(...sub(g.point, add(player.pos, [0, 40, 0]))) : 0,
      pull: bit === null ? 0 : Math.min(1, since(bit) / P.grappleRampTime),
    }));
  }
  if (!calm.matches) glowTime += dt;
  renderer.draw(eye, forward, up, P.fov * cam.fov, lines, { time: glowTime, speed: Math.min(1, len2(player.vel) / 900), ribbon });
}

/** Upper right: what to press on whatever was used last. Rebuilt only when the device or layout changes. */
let shown = '', caps = [];
function showControls() {
  const key = [input.device, input.padLayout, input.padName, input.padKind].join();
  if (key !== shown) {
    shown = key; caps = [];
    $('keys').replaceChildren(...controls(input.device, input.padLayout, input.padName, input.padKind).flatMap(({ does, keys }) => {
      const dt = document.createElement('dt'), dd = document.createElement('dd');
      dt.textContent = does;
      for (const [label, action] of keys) {
        const cap = document.createElement('kbd');
        cap.textContent = label;
        if (input.device === 'pad') cap.className = 'round';
        dd.append(cap); caps.push([cap, action]);
      }
      return [dt, dd];
    }));
  }
  for (const [cap, action] of caps) cap.classList.toggle('on', input.using(action));
}

const graph = $('graph'), ctx = graph.getContext('2d');
function hud() {
  const speed = len2(player.vel);
  $('speed').textContent = speed.toFixed(0);
  $('kmh').textContent = `${(speed * HU_TO_KMH).toFixed(0)} km/h`;
  $('peak').textContent = `peak ${peak.toFixed(0)}`;
  $('state').textContent = stateName(player);
  // Height gauge for wall bounces: shown on a wall, or in the air about to meet one.
  const near = player.climb || (!player.grounded && P.climb && predictWall(player, P, world, 0.4, true));
  $('gauge').hidden = !near || !P.wallBounce;
  if (near) {
    const pct = (h) => `${Math.max(0, Math.min(100, h / P.climbCutoff * 100))}%`;
    $('green').style.bottom = pct(P.bounceLow); $('green').style.height = pct(P.bounceHigh - P.bounceLow);
    $('mark').style.bottom = pct(player.pos[1] - player.climbBase);
    $('gauge').classList.toggle('go', !!player.climb && climbZone(player, P) === 'green');
  }
  // Mantle Boost prompt: a bar that fills as you come over the ledge. Jump while the marker is in the green.
  const m = P.mantleJump && P.mantleBoost && player.mantle;
  $('boost').hidden = !m;
  if (m) {
    const from = Math.max(0.5, 1 - P.glideWindow / P.mantleTime), go = m.t >= from && m.jumpTick == null;
    $('boost-green').style.left = `${from * 100}%`; $('boost-mark').style.left = `${m.t * 100}%`;
    $('boost').classList.toggle('go', go);
    const key = controls(input.device, input.padLayout, input.padName, input.padKind).find((r) => r.does.startsWith('Jump'))?.keys[0][0] ?? 'Jump';
    $('boost-key').textContent = `${key}: boost`;
  }
  const ready = Math.max(0, (player.slideReadyTick - player.tick) * TICK);
  $('slide').textContent = ready > 0 ? `slide boost in ${ready.toFixed(1)} s` : 'slide boost ready';
  $('cross').classList.toggle('inrange', !player.grapple && !!aimGrapple(player, input.yaw, input.pitch, P, world));
  showControls();

  const W = graph.width, H = graph.height, top = Math.max(600, peak * 1.1);
  const x = (i) => i / HISTORY * W, y = (v) => H - v / top * (H - 4) - 2;
  ctx.clearRect(0, 0, W, H);
  ctx.strokeStyle = '#ffffff55'; ctx.lineWidth = 1; ctx.setLineDash([4, 4]);
  ctx.beginPath(); ctx.moveTo(0, y(P.sprintSpeed)); ctx.lineTo(W, y(P.sprintSpeed)); ctx.stroke(); ctx.setLineDash([]);
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.beginPath();
  history.forEach((h, i) => (i ? ctx.lineTo(x(i), y(h.speed)) : ctx.moveTo(x(i), y(h.speed)))); ctx.stroke();
  const marks = { slide: '#f2c14e', 'wall kick': '#5fd3c6', 'wall jump': '#5fd3c6', lurch: '#ff8f6b', 'wall bounce': '#8fdc7a', superglide: '#8fdc7a', 'mantle boost': '#8fdc7a' };
  history.forEach((h, i) => { if (marks[h.mark]) { ctx.fillStyle = marks[h.mark]; ctx.beginPath(); ctx.arc(x(i), y(h.speed), 6, 0, 7); ctx.fill(); } });
}

function frame(now) {
  const dt = Math.max(0, Math.min(0.1, (now - last) / 1000)); // the first frame can be stamped before this script ran
  last = now;
  pickRules(); // the panel may have changed
  const onPad = input.device === 'pad';
  if (input.pollPad(dt)) { if (input.active) pause(); else setActive(true); }
  if (input.active && onPad && !input.padName) { pause(); $('lock-note').textContent = 'Your controller disconnected, so the game is paused.'; }
  showPad();
  if (input.active) {
    accumulator += dt * P.timeScale;
    while (accumulator >= TICK) { simulate(); accumulator -= TICK; }
  }
  render(accumulator / TICK, dt);
  hud();
  requestAnimationFrame(frame);
}

// The course is the front door. #practice opens the practice world, and #practice-6 a station in it.
const asked = /^#practice(?:-([1-8]))?$/.exec(location.hash);
if (asked) respawn((asked[1] ?? 1) - 1); else startCourse();
setActive(false);
// For scripting runs from the console: harness.tick(input => …) etc.
window.harness = { P: tuned, input, get world() { return world; }, get race() { return race; }, get player() { return player; }, respawn, startCourse, restart, setActive, simulate };
requestAnimationFrame(frame);
