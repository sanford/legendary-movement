// node --import ./scripts/use-rust.mjs ...: everything that asks for src/movement.js gets the Rust version instead.
import { registerHooks } from 'node:module';
registerHooks({ resolve: (name, context, next) => { const found = next(name, context); return found.url.endsWith('/src/movement.js') ? { ...found, url: found.url.replace('movement.js', 'movement-rust.js') } : found; } });
