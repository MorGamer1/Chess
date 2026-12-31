import { Chess } from 'chess.js';
import type { Game, Ply, Score } from '../analysis/types';

function readClock(comment: string | undefined): number | undefined {
  const match = comment?.match(/\[%clk\s+(\d+):(\d+):(\d+(?:\.\d+)?)\]/);
  if (!match) return undefined;
  return Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]);
}

/** Turns PGN text into a list of moves, each with the position around it. */
export function parseGame(pgn: string): Game {
  const chess = new Chess();
  try {
    chess.loadPgn(pgn);
  } catch {
    throw new Error("This PGN can't be read. Check that it holds one full game of standard chess.");
  }

  const headers = Object.fromEntries(
    Object.entries(chess.getHeaders()).filter(([, value]) => value != null),
  ) as Record<string, string>;
  const comments = new Map(chess.getComments().map(item => [item.fen, item.comment]));
  const history = chess.history({ verbose: true });
  if (history.length === 0) throw new Error('This game has no moves to review.');

  const plies: Ply[] = history.map(move => ({
    color: move.color,
    moveNumber: Number(move.before.split(' ')[5]),
    san: move.san,
    uci: move.lan,
    fenBefore: move.before,
    fenAfter: move.after,
    clock: readClock(comments.get(move.after)),
  }));

  let finalScore: Score | undefined;
  if (chess.isCheckmate()) {
    finalScore = { kind: 'over', value: chess.turn() === 'b' ? 1 : -1 };
  } else if (chess.isDraw() || chess.isThreefoldRepetition()) {
    finalScore = { kind: 'over', value: 0 };
  }

  // Chess.com's fair play rules forbid engine help in games still being played.
  const result = headers.Result ?? '*';
  if (!['1-0', '0-1', '1/2-1/2'].includes(result) && !finalScore) {
    throw new Error('This game has no result yet. Only finished games can be reviewed.');
  }

  return { headers, startFen: history[0]!.before, plies, finalScore };
}
