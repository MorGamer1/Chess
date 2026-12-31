import { readFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { createInterface } from 'node:readline';
import type { OpeningBook } from '../src/chess/openings';
import type { Transport } from '../src/engine/engine';

const require = createRequire(import.meta.url);

/** The same Stockfish build the browser uses, running in Node. */
export function nodeTransport(): Transport {
  const child = spawn(process.execPath, [require.resolve('stockfish/bin/stockfish-19-lite-single.js')]);
  const reader = createInterface({ input: child.stdout });
  return {
    send: command => child.stdin.write(`${command}\n`),
    onLine: listener => reader.on('line', listener),
    close: () => child.kill(),
  };
}

export const book: OpeningBook = JSON.parse(readFileSync('public/openings.json', 'utf8'));

export const OPERA = `[Event "Opera Game"]
[White "Paul Morphy"]
[Black "Duke Karl / Count Isouard"]
[Result "1-0"]

1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0`;
