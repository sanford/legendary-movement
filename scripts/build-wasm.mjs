// Builds src/movement.wasm from rust/. Needs Rust, and once: rustup target add wasm32-unknown-unknown
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url), at = (f) => new URL(f, root);

/** A fingerprint of everything the file is made from, kept beside it so a test can tell when it's out of date. */
export function sources() {
  const files = ['rust/legendary-movement/src/', 'rust/web/src/'].flatMap((d) => readdirSync(at(d)).filter((f) => f.endsWith('.rs')).sort().map((f) => d + f));
  const hash = createHash('sha256');
  for (const f of [...files, 'rust/web/Cargo.toml', 'rust/Cargo.toml']) hash.update(f).update(readFileSync(at(f), 'utf8').replaceAll('\r\n', '\n'));
  return hash.digest('hex');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const from = 'rust/target/wasm32-unknown-unknown/web/legendary_movement_web.wasm', flags = `--remap-path-prefix=${fileURLToPath(root)}=/ --remap-path-prefix=${process.env.HOME}=/home`;
  execFileSync('cargo', ['build', '--locked', '--profile', 'web', '-p', 'legendary-movement-web', '--target', 'wasm32-unknown-unknown'], { cwd: at('rust/'), stdio: 'inherit', env: { ...process.env, RUSTFLAGS: flags } });
  copyFileSync(at(from), at('src/movement.wasm'));
  writeFileSync(at('src/movement.wasm.sources'), sources() + '\n');
  console.log(`src/movement.wasm: ${(readFileSync(at(from)).length / 1024).toFixed(0)} KB`);
}
