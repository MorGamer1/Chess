import { Chess, type Color, type Square } from 'chess.js';
import { PIECE_VALUE } from '../chess/exchange';
import { findFork, materialSwing } from '../chess/tactics';
import type { Color as Side, EngineLine } from './types';

export type Idea = 'mate' | 'fork' | 'discovered' | 'pin' | 'skewer' | 'promotion' | 'freePiece' | 'combination';

/** Each idea with the puzzle theme that trains it. */
export const IDEAS: Record<Idea, { name: string; theme: string }> = {
  mate: { name: 'Checkmates', theme: 'mateIn2' },
  fork: { name: 'Forks', theme: 'fork' },
  discovered: { name: 'Discovered attacks', theme: 'discoveredAttack' },
  pin: { name: 'Pins', theme: 'pin' },
  skewer: { name: 'Skewers', theme: 'skewer' },
  promotion: { name: 'Promotions', theme: 'promotion' },
  freePiece: { name: 'Free pieces and pawns', theme: 'hangingPiece' },
  combination: { name: 'Longer combinations', theme: 'sacrifice' },
};

/**
 * The idea behind a strong line, or null when it doesn't win anything, such as
 * a quiet move that only improves the position.
 */
export function ideaOf(fen: string, line: EngineLine): Idea | null {
  const uci = line.pv[0];
  if (!uci) return null;
  const chess = new Chess(fen);
  const color = chess.turn();
  if (line.score.kind === 'mate' && line.score.value > 0 === (color === 'w')) return 'mate';
  const gain = materialSwing(fen, line.pv, color);
  if (gain <= 0) return null;

  // The idea may come after a preparing move or two, like a check that sets up a fork.
  for (const [step, played] of line.pv.slice(0, 5).entries()) {
    const position = chess.fen();
    const move = chess.move(played);
    if (step % 2 === 1) continue; // the opponent's answer
    if (findFork(position, played).length) return 'fork';
    if (isDiscovered(new Chess(position), chess, move.to, color)) return 'discovered';
    const lineUp = findLineUp(chess, move.to, color);
    if (lineUp) return lineUp;
    if (move.promotion) return 'promotion';
    if (step === 0 && move.captured) return 'freePiece';
  }
  return 'combination';
}

const enemyOf = (color: Side): Color => (color === 'w' ? 'b' : 'w');

/** True when the move opens the way for another piece to attack something that matters. */
function isDiscovered(before: Chess, after: Chess, to: Square, color: Color) {
  const enemy = enemyOf(color);
  return after.board().flat().some(piece => {
    if (!piece || piece.color !== enemy || piece.type === 'p') return false;
    const old = new Set(before.attackers(piece.square, color));
    return after.attackers(piece.square, color).some(from => {
      if (from === to || old.has(from)) return false;
      const attacker = PIECE_VALUE[after.get(from)!.type];
      return piece.type === 'k' || PIECE_VALUE[piece.type] > attacker || after.attackers(piece.square, enemy).length === 0;
    });
  });
}

const DIRECTIONS = {
  b: [[1, 1], [1, -1], [-1, 1], [-1, -1]],
  r: [[1, 0], [-1, 0], [0, 1], [0, -1]],
};

/** Two enemy pieces on one line of a bishop, rook or queen: a pin or a skewer. */
function findLineUp(chess: Chess, from: Square, color: Color): 'pin' | 'skewer' | null {
  const own = chess.get(from)!;
  if (!['b', 'r', 'q'].includes(own.type)) return null;
  const directions = [
    ...(own.type !== 'r' ? DIRECTIONS.b : []),
    ...(own.type !== 'b' ? DIRECTIONS.r : []),
  ];
  const value = (type: string) => (type === 'k' ? 100 : PIECE_VALUE[type as keyof typeof PIECE_VALUE]);
  for (const [stepX, stepY] of directions) {
    const found: string[] = [];
    let x = from.charCodeAt(0) + stepX!;
    let y = Number(from[1]) + stepY!;
    for (; x >= 97 && x <= 104 && y >= 1 && y <= 8 && found.length < 2; x += stepX!, y += stepY!) {
      const piece = chess.get(`${String.fromCharCode(x)}${y}` as Square);
      if (!piece) continue;
      if (piece.color === color) break;
      found.push(piece.type);
    }
    const [front, behind] = found;
    if (!front || !behind || front === 'p' || behind === 'p') continue;
    if (value(behind) > value(front) && value(behind) > value(own.type)) return 'pin';
    if (value(front) > value(behind) && value(front) > value(own.type)) return 'skewer';
  }
  return null;
}
