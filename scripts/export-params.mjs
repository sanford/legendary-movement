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

/** The same table as Rust source, so the crate can never drift from the JavaScript. */
export function buildRust() {
  const snake = (k) => k.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`), num = (v) => (Number.isInteger(v) ? `${v}.0` : `${v}`);
  const all = Object.entries(SPEC), text = (v) => JSON.stringify(v);
  const presets = Object.entries(PRESETS).map(([name, over]) => {
    const o = Object.entries(over);
    return `            ${text(name)} => ${o.length ? `Self { ${o.map(([k, v]) => `${snake(k)}: ${num(v)}`).join(', ')}, ..base }` : 'base'},`;
  });
  return `// Generated from src/params.js by \`npm run params\`. Do not edit by hand.
use crate::spec::{Source, Spec};

/// Every tunable number. Switches are \`1.0\` (on) or \`0.0\` (off). Speeds are hu/s, 1 hu = 1 inch.
#[derive(Clone, Debug, PartialEq)]
pub struct Params {
${all.map(([k, s]) => `    /// ${s.label}${s.note ? `. ${s.note}` : ''} (${s.src})\n    pub ${snake(k)}: f64,`).join('\n')}
}

/// Names accepted by [\`Params::preset\`].
pub const PRESETS: [&str; ${Object.keys(PRESETS).length}] = [${Object.keys(PRESETS).map(text).join(', ')}];

/// Range, label and source of every parameter, in the same order as [\`Params\`]. Handy for tuning panels.
pub const SPECS: [Spec; ${all.length}] = [
${all.map(([k, s]) => `    Spec { name: ${text(k)}, group: ${text(s.group)}, label: ${text(s.label)}, default: ${num(s.value)}, min: ${num(s.min)}, max: ${num(s.max)}, step: ${num(s.step)}, source: Source::${s.src[0].toUpperCase()}${s.src.slice(1)}, note: ${text(s.note)} },`).join('\n')}
];

impl Default for Params {
    fn default() -> Self {
        Self {
${all.map(([k, s]) => `            ${snake(k)}: ${num(s.value)},`).join('\n')}
        }
    }
}

impl Params {
    /// A named starting point, or \`None\` if the name is not in [\`PRESETS\`].
    pub fn preset(name: &str) -> Option<Self> {
        let base = Self::default();
        Some(match name {
${presets.join('\n')}
            _ => return None,
        })
    }

    /// Look a value up by the name used in \`params.json\`, such as \`"sprintSpeed"\`.
    pub fn get(&self, name: &str) -> Option<f64> {
        Some(match name {
${all.map(([k]) => `            ${text(k)} => self.${snake(k)},`).join('\n')}
            _ => return None,
        })
    }

    /// Mutable access by \`params.json\` name.
    pub fn get_mut(&mut self, name: &str) -> Option<&mut f64> {
        Some(match name {
${all.map(([k]) => `            ${text(k)} => &mut self.${snake(k)},`).join('\n')}
            _ => return None,
        })
    }
}
`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  writeFileSync(new URL('../params.json', import.meta.url), build());
  writeFileSync(new URL('../rust/legendary-movement/src/params.rs', import.meta.url), buildRust());
}
