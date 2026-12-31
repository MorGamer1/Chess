import type { Game, PositionEval } from '../analysis/types';
import { Engine, type Transport } from './engine';

export type AnalyzeOptions = {
  depth: number;
  engines: number;
  createTransport: () => Transport;
  signal?: AbortSignal;
  onEval?: (index: number, result: PositionEval) => void;
};

/**
 * Searches every position of a game. Several engines share the work: each one
 * takes the next position that nobody has started.
 */
export async function analyzeGame(game: Game, options: AnalyzeOptions): Promise<PositionEval[]> {
  const { depth, engines: count, createTransport, signal, onEval } = options;
  const moves = game.plies.map(ply => ply.uci);
  const total = moves.length + 1;
  const results: PositionEval[] = new Array(total);
  let next = 0;

  if (game.finalScore) {
    results[total - 1] = { depth: 0, lines: [], score: game.finalScore };
    onEval?.(total - 1, results[total - 1]!);
  }
  const lastToSearch = game.finalScore ? total - 1 : total;

  const transports = Array.from({ length: Math.min(count, lastToSearch) }, createTransport);
  const closeAll = () => transports.forEach(transport => transport.close());

  const work = async (transport: Transport) => {
    const engine = await Engine.start(transport);
    while (next < lastToSearch && !signal?.aborted) {
      const index = next++;
      const fen = game.plies[index]?.fenBefore ?? game.plies.at(-1)!.fenAfter;
      const result = await engine.search({
        startFen: game.startFen,
        moves: moves.slice(0, index),
        turn: fen.split(' ')[1] as 'w' | 'b',
        depth,
        lines: 2,
      });
      results[index] = result;
      if (!signal?.aborted) onEval?.(index, result);
    }
  };

  try {
    const cancelled = new Promise<never>((_, reject) => {
      signal?.addEventListener('abort', () => reject(new DOMException('Cancelled', 'AbortError')), { once: true });
    });
    await Promise.race([Promise.all(transports.map(work)), cancelled]);
    return results;
  } finally {
    closeAll();
  }
}
