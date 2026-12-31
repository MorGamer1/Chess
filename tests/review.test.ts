import { expect, it } from 'vitest';
import { exportPgn } from '../src/analysis/exportPgn';
import { buildReview } from '../src/analysis/review';
import { parseGame } from '../src/chess/game';
import { analyzeGame } from '../src/engine/analyzeGame';
import { book, nodeTransport, OPERA } from './helpers';

// These run the real Stockfish, at a low depth to stay quick.
async function review(pgn: string) {
  const game = parseGame(pgn);
  const evals = await analyzeGame(game, { depth: 12, engines: 2, createTransport: nodeTransport });
  const result = buildReview(game, evals, book, 12);
  const labelOf = (san: string) => result.moves[game.plies.findIndex(ply => ply.san === san)]!.label;
  return { game, result, labelOf };
}

it('finds Morphy\'s queen sacrifice and exports a PGN that can be read again', async () => {
  const { game, result, labelOf } = await review(OPERA);
  expect(labelOf('Qb8+')).toBe('brilliant');
  expect(result.accuracy.w).toBeGreaterThan(result.accuracy.b!);

  const pgn = exportPgn(game, result);
  expect(pgn).toContain('Qb8+ $3');
  expect(parseGame(pgn).plies.map(ply => ply.uci)).toEqual(game.plies.map(ply => ply.uci));
});

it('finds Legal\'s mate and the greedy blunder that allows it', async () => {
  const { labelOf } = await review(
    '[Result "1-0"]\n\n1. e4 e5 2. Nf3 d6 3. Bc4 Bg4 4. Nc3 g6 5. Nxe5 Bxd1 6. Bxf7+ Ke7 7. Nd5# 1-0',
  );
  expect(labelOf('Nxe5')).toBe('brilliant');
  expect(labelOf('Bxd1')).toBe('blunder');
  expect(labelOf('Nd5#')).toBe('best');
});

it('stops when it is cancelled', async () => {
  const abort = new AbortController();
  const work = analyzeGame(parseGame(OPERA), {
    depth: 30, engines: 1, createTransport: nodeTransport, signal: abort.signal,
  });
  setTimeout(() => abort.abort(), 300);
  await expect(work).rejects.toThrow('Cancelled');
});
