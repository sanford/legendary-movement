// What to press, for whichever device was used last. Pure data; main.js draws it.
import { PADS, PAD_HOLD } from './input.js';

const XBOX = { 0: 'A', 1: 'B', 2: 'X', 3: 'Y', 4: 'LB', 5: 'RB', 7: 'RT', 9: 'Menu' };
const PLAYSTATION = { 0: '✕', 1: '○', 2: '□', 3: '△', 4: 'L1', 5: 'R1', 7: 'R2', 9: 'Options' };

/** Button names for a gamepad, from the id the browser gives it. Anything unknown gets Xbox names, the usual default. */
export const padNames = (id = '') => (/054c|playstation|dualsense|dualshock/i.test(id) ? PLAYSTATION : XBOX);

/** Rows of { does, keys: [[label, action]] }. The action lights the key up while it's in use. */
export function controls(device, layout = 'Default', id = '') {
  if (device !== 'pad') return [
    { does: 'Move', keys: [['W', 'forward'], ['A', 'left'], ['S', 'back'], ['D', 'right']] },
    { does: 'Look', keys: [['Mouse', 'look']] },
    { does: 'Jump', keys: [['Space', 'jump']] },
    { does: 'Crouch, slide', keys: [['C', 'crouch'], ['Shift', 'crouch']] },
    { does: 'Grapple', keys: [['E', 'grapple'], ['Right mouse', 'grapple']] },
    { does: 'Restart', keys: [['R', 'restart']] },
    { does: 'Pause', keys: [['Esc', 'pause']] },
  ];
  const map = PADS[layout], name = padNames(id);
  return [
    { does: 'Move', keys: [['Left stick', 'move']] },
    { does: 'Look', keys: [['Right stick', 'look']] },
    { does: 'Jump', keys: [[name[map.jump], 'jump']] },
    { does: 'Crouch, slide', keys: [[name[PAD_HOLD], 'hold']] },
    { does: 'Crouch on, off', keys: [[name[map.crouch], 'crouch']] },
    { does: 'Grapple', keys: [[name[map.grapple], 'grapple']] },
    { does: 'Pause', keys: [[name[9], 'pause']] },
  ];
}

/** The grapple button in words, for hints. */
export const grappleKey = (device, layout, id) => controls(device, layout, id).find((r) => r.does === 'Grapple').keys.map(([k]) => k.toLowerCase() === 'right mouse' ? 'right mouse' : k).join(' or ');
