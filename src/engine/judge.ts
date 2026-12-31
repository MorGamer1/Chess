import { Chess } from 'chess.js';
import { chanceFor } from '../analysis/score';
import { browserTransport, Engine } from './engine';

let engine: Promise<Engine> | null = null;
let turn: Promise<unknown> = Promise.resolve();

/** Asks Stockfish whether a move is about as good as the best one. */
export function isNearlyBest(fen: string, uci: string): Promise<boolean> {
  const check = async () => {
    engine ??= Engine.start(browserTransport());
    try {
      const ready = await engine;
      const chess = new Chess(fen);
      const color = chess.turn();
      const before = await ready.search({ startFen: fen, moves: [], turn: color, depth: 14, lines: 1 });
      chess.move(uci);
      if (chess.isCheckmate()) return true;
      if (chess.isGameOver()) return chanceFor(color, before.score) <= 0.55;
      const after = await ready.search({ startFen: fen, moves: [uci], turn: chess.turn(), depth: 14, lines: 1 });
      return chanceFor(color, before.score) - chanceFor(color, after.score) <= 0.05;
    } catch (problem) {
      engine = null; // start a new one next time
      throw problem;
    }
  };
  const result = turn.then(check);
  turn = result.catch(() => {});
  return result;
}
