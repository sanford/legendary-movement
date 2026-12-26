// node --import ./scripts/use-port.mjs ...: everything that asks for src/movement.js gets the plain JavaScript port instead.
import { registerHooks } from 'node:module';
registerHooks({ resolve: (name, context, next) => { const found = next(name, context); return found.url.endsWith('/src/movement.js') ? { ...found, url: found.url.replace('/src/movement.js', '/engines/javascript/movement.js') } : found; } });
