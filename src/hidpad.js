// Back buttons, which browsers leave out of the normal gamepad support. With your permission, Chrome, Edge and Brave can
// read a controller directly (WebHID), so this works without Steam or any mapping software.
//   Steam Controller (2026): everything, since browsers don't see it as a gamepad at all
//   Xbox Elite Series 2 over Bluetooth: the lower left paddle. The browser already handles the rest
// Report layouts are facts from SDL's drivers (zlib license): SDL_hidapi_steam_triton.c and SDL_hidapi_xboxone.c.

const VALVE = 0x28de, MICROSOFT = 0x045e;
const FILTERS = [0x1302, 0x1303, 0x1304].map((productId) => ({ vendorId: VALVE, productId })) // cable, Bluetooth, puck
  .concat([0x0b05, 0x0b22].map((productId) => ({ vendorId: MICROSOFT, productId }))); // Bluetooth, older and newer firmware
const TRIGGER = 4000; // of 32767: how far a trigger is pulled before it counts, about the same as browsers use

// The browser's button order, and the bit for each in the Steam Controller's report. 6 and 7 are the triggers.
const STEAM = { 0: 0x1, 1: 0x2, 2: 0x4, 3: 0x8, 4: 0x80000, 5: 0x200, 8: 0x4000, 9: 0x40, 10: 0x8000, 11: 0x20, 12: 0x2000, 13: 0x400, 14: 0x1000, 15: 0x800, 16: 0x10000 };

/** A Steam Controller report as a standard gamepad, plus its back buttons. null if it's some other report. The report number isn't part of `view`. */
export function readSteam(report, view) {
  if (![0x42, 0x45, 0x47].includes(report) || view.byteLength < 17) return null;
  const bits = view.getUint32(1, true), axis = (at, flip = 1) => Math.max(-1, Math.min(1, view.getInt16(at, true) / 32767)) * flip;
  const buttons = Array.from({ length: 17 }, (_, i) => ({ pressed: i === 6 ? view.getInt16(5, true) > TRIGGER : i === 7 ? view.getInt16(7, true) > TRIGGER : !!(bits & STEAM[i]) }));
  return {
    pad: { connected: true, mapping: 'standard', id: 'Steam Controller', buttons, axes: [axis(9), axis(11, -1), axis(13), axis(15, -1)] },
    back: { hold: !!(bits & 0x40000), jump: !!(bits & 0x80), grapple: !!(bits & 0x100) }, // L5, R4, R5
  };
}

// Where the paddles and the active profile are, for each length of report the Elite's firmware has used.
const ELITE = { 54: [32, 34], 38: [16, 18], 19: [18, 16] };
/** The Elite Series 2's lower left paddle. With a profile on, the paddle already presses whatever that profile says, so it's left alone. */
export function readElite(report, view) {
  const at = ELITE[view.byteLength];
  if (report !== 1 || !at) return null;
  return { back: { hold: !view.getUint8(at[1]) && !!(view.getUint8(at[0]) & 8) } };
}

/** What the back buttons are called, for the controls on screen. */
export const BACK_NAMES = { steam: { hold: 'L5', jump: 'R4', grapple: 'R5' }, elite: { hold: 'Lower left paddle' } };

const MAC_HELP = 'On a Mac, follow the steps below.'; // Macs keep browsers away from these controllers until you allow it. The steps are in index.html
const onMac = () => /Mac/.test(globalThis.navigator?.userAgent ?? '');

export class HidPads {
  /** say: called with a message for the menu whenever something changes. */
  constructor(hid, say = () => {}) {
    Object.assign(this, { hid, say, open: new Map() });
    if (!hid) return;
    hid.addEventListener('connect', (e) => this.attach(e.device));
    hid.addEventListener('disconnect', (e) => { if (this.open.delete(e.device)) this.say('Controller disconnected.'); });
    this.ready = hid.getDevices().then((list) => Promise.all(list.map((d) => this.attach(d))), () => {}); // allowed on an earlier visit
    setInterval(() => { if (document.hasFocus()) for (const d of this.open.keys()) this.quiet(d); }, 2000);
  }

  /** Ask for a controller. Only works from a click. */
  async connect() {
    let list;
    try { list = await this.hid.requestDevice({ filters: FILTERS }); } catch (e) { return this.say(`Couldn't ask for a controller: ${e.message}`); }
    if (!list.length) return this.say(`No controller chosen. If yours wasn't in the list, check that it's on and connected.${onMac() ? ` ${MAC_HELP}` : ''}`);
    for (const d of list) await this.attach(d);
  }

  async attach(device) {
    const steam = device.vendorId === VALVE;
    if (this.open.has(device) || !FILTERS.some((f) => f.vendorId === device.vendorId && f.productId === device.productId)) return;
    try { if (!device.opened) await device.open(); } catch {
      return this.say('Found the controller, but the computer refused to open it. Quit Steam if it is running, then try again.' + (onMac() ? ` ${MAC_HELP}` : ''));
    }
    const state = { kind: steam ? 'steam' : 'elite', now: null, when: 0 }, read = steam ? readSteam : readElite;
    this.open.set(device, state);
    device.addEventListener('inputreport', (e) => { const now = read(e.reportId, e.data); if (now) Object.assign(state, { now, when: performance.now() }); });
    this.quiet(device);
    this.say(steam ? 'Steam Controller connected. L5 holds crouch, R4 jumps, R5 grapples.' : 'Elite Series 2 connected. The lower left paddle holds crouch when no profile light is on.');
  }

  /** The Steam Controller also acts as a mouse and keyboard. This turns that off for a few seconds; it comes back by itself. */
  quiet(device) {
    if (device.vendorId !== VALVE) return;
    const words = new Uint8Array(63); words.set([0x87, 3, 9, 0, 0]); // change a setting, 3 bytes, number 9 (mouse and keyboard), off
    device.sendFeatureReport(1, words).catch(() => {});
  }

  /** The latest { kind, pad?, back } from whichever controller spoke last, or null. The Elite only speaks when something changes. */
  latest() {
    let best = null;
    for (const s of this.open.values()) if (s.now && (s.kind === 'elite' || performance.now() - s.when < 1000) && (!best || s.when > best.when)) best = s;
    return best && { kind: best.kind, ...best.now };
  }
}
