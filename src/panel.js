// Live tuning panel generated from SPEC.
import { SPEC, PERSONAL_KEYS, PRESETS, applyPreset } from './params.js';

const STORE = 'movement-params';
const SOURCES = { game: 'Checked against Titanfall 2 settings', recon: 'From community reconstruction or measurement', guess: 'A guess: tune by feel' };

export function loadParams() {
  const P = applyPreset(Object.keys(PRESETS)[0]);
  try {
    const saved = JSON.parse(localStorage.getItem(STORE) ?? '{}');
    for (const k in saved) if (k in P && Number.isFinite(saved[k])) P[k] = saved[k];
  } catch { /* unreadable or blocked storage: use defaults */ }
  return P;
}

export function buildPanel(root, P) {
  const rows = {};
  const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
  const save = () => {
    const changed = Object.fromEntries(Object.entries(P).filter(([k, v]) => v !== SPEC[k].value));
    try { localStorage.setItem(STORE, JSON.stringify(changed)); } catch { /* storage blocked */ }
  };
  const show = (k) => {
    rows[k].slider.value = P[k]; rows[k].num.value = +P[k].toFixed(3);
    rows[k].row.classList.toggle('changed', P[k] !== SPEC[k].value);
  };
  const setAll = (next) => { Object.assign(P, next); Object.keys(P).forEach(show); save(); };

  const preset = el('select', { id: 'preset' }, el('option', { value: '', textContent: 'Load a preset…' }), ...Object.keys(PRESETS).map((n) => el('option', { value: n, textContent: n })));
  preset.onchange = () => { if (preset.value) setAll({ ...applyPreset(preset.value), ...Object.fromEntries(PERSONAL_KEYS.map((k) => [k, P[k]])) }); preset.value = ''; };
  const copy = el('button', { type: 'button', textContent: 'Copy values' });
  copy.onclick = async () => {
    try { await navigator.clipboard.writeText(JSON.stringify(P, null, 2)); copy.textContent = 'Copied'; }
    catch { copy.textContent = 'Copy failed'; }
    setTimeout(() => { copy.textContent = 'Copy values'; }, 1200);
  };
  root.append(el('div', { className: 'tools' }, preset, copy),
    el('p', { className: 'legend' }, ...Object.entries(SOURCES).flatMap(([k, t]) => [el('i', { className: `src ${k}` }), `${t} `, el('br')])));

  const groups = {};
  for (const [k, spec] of Object.entries(SPEC)) {
    const g = groups[spec.group] ??= root.appendChild(el('details', { open: spec.group === 'Slide' }, el('summary', { textContent: spec.group })));
    const range = { min: spec.min, max: spec.max, step: spec.step };
    const slider = el('input', { type: 'range', id: `p-${k}`, ...range });
    const num = el('input', { type: 'number', ...range, step: 'any' });
    num.setAttribute('aria-label', spec.label);
    const name = el('label', { htmlFor: `p-${k}` }, el('i', { className: `src ${spec.src}`, title: SOURCES[spec.src] }), spec.label);
    const undo = el('button', { type: 'button', className: 'undo', textContent: 'Reset', title: `Back to ${spec.value}` });
    const row = el('div', { className: 'row' }, name, undo, slider, num);
    if (spec.note) row.append(el('small', { textContent: spec.note }));
    rows[k] = { row, slider, num };
    const set = (v) => { if (!Number.isFinite(v)) return; P[k] = Math.min(spec.max, Math.max(spec.min, v)); show(k); save(); };
    slider.oninput = () => set(+slider.value);
    num.onchange = () => set(parseFloat(num.value));
    undo.onclick = () => set(spec.value);
    g.append(row);
    show(k);
  }
}
