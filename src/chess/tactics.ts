import { Chess, type Color, type Square } from 'chess.js';
import { PIECE_NAME, PIECE_VALUE } from './exchange';

function materialFor(chess: Chess, color: Color) {
  let total = 0;
  for (const piece of chess.board().flat()) {
    if (piece) total += PIECE_VALUE[piece.type] * (piece.color === color ? 1 : -1);
  }
  return total;
}

/**
 * What a line of moves wins (+) or costs (-) in pawns for a player. It only
 * looks at moments when the captures have stopped, so half a trade isn't
 * mistaken for a won piece.
 */
export function materialSwing(fen: string, line: string[], color: Color, limit = 8): number {
  const chess = new Chess(fen);
  const start = materialFor(chess, color);
  let settled = 0;
  for (const [index, uci] of line.slice(0, limit).entries()) {
    let captured: string | undefined;
    try {
      captured = chess.move(uci).captured;
    } catch {
      break;
    }
    const next = line[index + 1];
    const target = uci.slice(2, 4);
    const isTakenBack = next?.slice(2, 4) === target && chess.get(target as Square) !== undefined;
    const isUnfinished = captured !== undefined && !next; // the reply is unknown
    if (!isTakenBack && !isUnfinished) settled = materialFor(chess, color) - start;
  }
  return settled;
}

/** 9 becomes "a queen", 2 becomes "a rook for a minor piece". */
export function nameMaterial(pawns: number): string {
  if (pawns >= 8) return 'a queen';
  if (pawns >= 5) return 'a rook';
  if (pawns >= 3) return 'a piece';
  if (pawns === 2) return 'the exchange or two pawns';
  return 'a pawn';
}

/** The pieces a move attacks at once, when it attacks two or more that matter. */
export function findFork(fenBefore: string, uci: string): string[] {
  const chess = new Chess(fenBefore);
  const move = chess.move(uci);
  const enemy: Color = move.color === 'w' ? 'b' : 'w';
  const own = PIECE_VALUE[move.promotion ?? move.piece];
  const targets: string[] = [];
  for (const piece of chess.board().flat()) {
    if (!piece || piece.color !== enemy || piece.type === 'p') continue;
    if (!chess.attackers(piece.square, move.color).includes(move.to)) continue;
    const isDefended = chess.attackers(piece.square, enemy).length > 0;
    if (piece.type === 'k' || PIECE_VALUE[piece.type] > own || !isDefended) targets.push(PIECE_NAME[piece.type]);
  }
  return targets.length >= 2 ? targets : [];
}

/** The same position with the other side to move, to see what is threatened. */
export function passMove(fen: string): string | null {
  if (new Chess(fen).inCheck()) return null;
  const parts = fen.split(' ');
  parts[1] = parts[1] === 'w' ? 'b' : 'w';
  parts[3] = '-';
  const passed = parts.join(' ');
  try {
    return new Chess(passed).isGameOver() ? null : passed;
  } catch {
    return null;
  }
}
