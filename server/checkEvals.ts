import { Chess } from 'chess.js';
import type { EngineLine, PositionEval, Score } from '../src/analysis/types';
import { parseGame } from '../src/chess/game';

const isWhole = (value: unknown, limit: number): value is number =>
  Number.isInteger(value) && Math.abs(value as number) <= limit;

function readScore(value: unknown): Score {
  const { kind, value: number } = (value ?? {}) as Record<string, unknown>;
  if (kind === 'cp' && isWhole(number, 100_000)) return { kind, value: number };
  if (kind === 'mate' && isWhole(number, 1000)) return { kind, value: number };
  if (kind === 'over' && isWhole(number, 1)) return { kind, value: number as 1 | 0 | -1 };
  throw new Error('This is not a score.');
}

function readLine(value: unknown, fen: string): EngineLine {
  const { score, pv } = (value ?? {}) as Record<string, unknown>;
  if (!Array.isArray(pv) || pv.length === 0 || pv.length > 200) throw new Error('This is not a line.');
  const chess = new Chess(fen);
  for (const move of pv) chess.move(String(move)); // throws when a move is illegal
  return { score: readScore(score), pv: pv.map(String) };
}

/**
 * Checks what a browser sends before it is saved: one evaluation for each
 * position of the game, with real scores and legal moves, and nothing else.
 */
export function checkEvals(pgn: string, value: unknown): PositionEval[] {
  const { plies } = parseGame(pgn);
  if (!Array.isArray(value) || value.length !== plies.length + 1) throw new Error('This analysis is of another game.');
  return value.map((item, i) => {
    const { depth, lines, score } = (item ?? {}) as Record<string, unknown>;
    if (!isWhole(depth, 100) || !Array.isArray(lines) || lines.length > 5) throw new Error('This is not an evaluation.');
    const fen = plies[i]?.fenBefore ?? plies.at(-1)!.fenAfter;
    return { depth, lines: lines.map(line => readLine(line, fen)), score: readScore(score) };
  });
}
