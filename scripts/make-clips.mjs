// Regenerates docs/clips/*.webp from the movement code. Needs Chrome and img2webp (from the webp package).
//   npm run clips            all of them
//   npm run clips slide      just one
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url)), out = join(root, 'docs/clips');
const chromePath = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PORT = 5188, DEBUG = 9355, STEP = 3; // 3 ticks per frame = 20 fps
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const tmp = mkdtempSync(join(tmpdir(), 'clips-'));
mkdirSync(out, { recursive: true });

const server = spawn(process.execPath, [join(root, 'serve.mjs')], { env: { ...process.env, PORT }, stdio: 'ignore' });
const chrome = spawn(chromePath, ['--headless=new', `--remote-debugging-port=${DEBUG}`, `--user-data-dir=${join(tmp, 'profile')}`, '--no-first-run', '--enable-unsafe-swiftshader', 'about:blank'], { stdio: 'ignore' });
try {
  let page;
  for (let i = 0; i < 50 && !page; i++) {
    await sleep(200);
    page = await fetch(`http://127.0.0.1:${DEBUG}/json`).then((r) => r.json()).then((t) => t.find((x) => x.type === 'page')).catch(() => null);
  }
  if (!page) throw new Error('Chrome did not start. Set CHROME to its path.');
  const ws = new WebSocket(page.webSocketDebuggerUrl), waiting = new Map();
  await new Promise((r) => { ws.onopen = r; });
  ws.onmessage = ({ data }) => { const m = JSON.parse(data); waiting.get(m.id)?.(m.result); waiting.delete(m.id); };
  let id = 0;
  const send = (method, params = {}) => new Promise((r) => { waiting.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
  const run = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  };
  await send('Emulation.setDeviceMetricsOverride', { width: 640, height: 360, deviceScaleFactor: 0.75, mobile: false });
  await send('Page.navigate', { url: `http://localhost:${PORT}/scripts/clips.html` });
  let names;
  for (let i = 0; i < 50 && !names; i++) { await sleep(200); names = await run('window.names'); }

  for (const name of names.filter((n) => process.argv.length < 3 || process.argv.includes(n))) {
    const dir = join(tmp, name), frames = [];
    mkdirSync(dir);
    const ticks = await run(`begin(${JSON.stringify(name)})`);
    for (let f = 0; f * STEP < ticks; f++) {
      await run(`frame(${STEP})`);
      const { data } = await send('Page.captureScreenshot', { format: 'png' });
      frames.push(join(dir, `${f}.png`));
      writeFileSync(frames.at(-1), Buffer.from(data, 'base64'));
    }
    const { status, stderr } = spawnSync('img2webp', ['-loop', '0', '-lossy', '-q', '60', '-m', '6', '-d', '50', ...frames, '-o', join(out, `${name}.webp`)]);
    if (status !== 0) throw new Error(`img2webp failed: ${stderr ?? 'is it installed? (brew install webp)'}`);
    console.log(name, '|', await run('report()'));
  }
  ws.close();
} finally {
  chrome.kill(); server.kill();
  await sleep(500);
  rmSync(tmp, { recursive: true, force: true, maxRetries: 5 });
}
