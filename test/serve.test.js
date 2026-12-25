import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('the local server works from inside a folder with a dot in front, and still hides dot files', async () => {
  const top = mkdtempSync(join(tmpdir(), 'serve-')), dir = join(top, '.hidden', 'game');
  mkdirSync(dir, { recursive: true });
  copyFileSync(new URL('../serve.mjs', import.meta.url), join(dir, 'serve.mjs'));
  writeFileSync(join(dir, 'index.html'), 'hello'); writeFileSync(join(dir, '.secret'), 'no');
  const port = 20000 + process.pid % 20000, child = spawn(process.execPath, [join(dir, 'serve.mjs')], { env: { ...process.env, PORT: port }, stdio: ['ignore', 'pipe', 'inherit'] });
  try {
    await new Promise((r) => child.stdout.once('data', r));
    const get = (path) => fetch(`http://127.0.0.1:${port}${path}`).then((r) => r.status);
    assert.deepEqual([await get('/'), await get('/.secret'), await get('/%2e%2e/%2e%2e/x')], [200, 404, 404]);
  } finally { child.kill(); rmSync(top, { recursive: true, force: true }); }
});
