// Copies the small single-threaded Stockfish build out of node_modules
// into public/engine, so the browser can load it as a Web Worker.
import { copyFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const packageDir = dirname(require.resolve('stockfish/package.json'));
const target = new URL('../public/engine/', import.meta.url).pathname;

mkdirSync(target, { recursive: true });
copyFileSync(join(packageDir, 'bin/stockfish-19-lite-single.js'), join(target, 'stockfish.js'));
copyFileSync(join(packageDir, 'bin/stockfish-19-lite-single.wasm'), join(target, 'stockfish.wasm'));
copyFileSync(join(packageDir, 'Copying.txt'), join(target, 'LICENSE.txt'));
