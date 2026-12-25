// Writes params.json so projects in any language can read the numbers without running JavaScript.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PRESETS, SPEC, applyPreset } from '../src/params.js';

export const build = () => JSON.stringify({
  units: { length: 'hammer unit (1 hu = 1 inch = 0.0254 m)', time: 'seconds', angle: 'degrees', tick: '1/60 s' },
  sources: {
    game: "verified against Titanfall 2 settings",
    recon: 'community reconstruction or in-game measurement',
    guess: 'nothing published was found',
  },
  params: SPEC,
  presets: Object.fromEntries(Object.keys(PRESETS).map((name) => [name, applyPreset(name)])),
}, null, 2) + '\n';

if (process.argv[1] === fileURLToPath(import.meta.url)) writeFileSync(new URL('../params.json', import.meta.url), build());
