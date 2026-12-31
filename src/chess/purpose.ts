import { Chess, type Color, type PieceSymbol, type Square } from 'chess.js';
import { PIECE_NAME, PIECE_VALUE } from './exchange';

export type Purpose = {
  /** Continues a sentence that starts with the move: "protects the knight on f3". */
  text: string;
  /** Squares of the enemy pieces this is about, to draw arrows to. */
  targets: Square[];
};

type Placed = { square: Square; type: PieceSymbol; color: Color };

const piecesOf = (chess: Chess, color: Color) =>
  chess.board().flat().filter((piece): piece is Placed => piece?.color === color);

/** True when the other side can win something by taking the piece on this square. */
function isInDanger(chess: Chess, { square, type, color }: Placed) {
  if (type === 'k') return false;
  const attackers = chess.attackers(square, color === 'w' ? 'b' : 'w');
  if (attackers.length === 0) return false;
  const defenders = chess.attackers(square, color);
  if (defenders.length === 0) return true;
  // A king can't take a defended piece, and other pieces only gain from a trade up.
  return attackers.some(from => {
    const attacker = chess.get(from)!.type;
    return attacker !== 'k' && PIECE_VALUE[attacker] < PIECE_VALUE[type];
  });
}

const nameOf = ({ type, square }: Placed) => `${PIECE_NAME[type]} on ${square}`;
const listNames = (names: string[]) =>
  names.length > 1 ? `${names.slice(0, -1).join(', ')} and the ${names.at(-1)}` : names[0]!;

/** What a move does on the board, most important first. Taking something isn't in this list. */
export function purposesOf(fen: string, uci: string): Purpose[] {
  const before = new Chess(fen);
  const after = new Chess(fen);
  const move = after.move(uci);
  const { color } = move;
  const enemy: Color = color === 'w' ? 'b' : 'w';
  const purposes: Purpose[] = [];
  const add = (text: string, targets: Square[] = []) => purposes.push({ text, targets });

  if (before.inCheck()) add('gets the king out of check');

  // Pieces of yours that could be won before the move and can't be now.
  const moved: Placed = { square: move.from, type: move.piece, color };
  const isSafeNow = !isInDanger(after, { square: move.to, type: move.promotion ?? move.piece, color });
  if (!before.inCheck() && isInDanger(before, moved) && isSafeNow) add(`moves the ${PIECE_NAME[move.piece]} out of danger`);
  const saved = piecesOf(before, color).filter(piece => {
    if (piece.square === move.from || after.get(piece.square)?.type !== piece.type) return false;
    return isInDanger(before, piece) && !isInDanger(after, piece);
  });
  if (saved.length) add(`protects the ${listNames(saved.map(nameOf))}`);

  // Enemy pieces that can be won now and couldn't before.
  const attacked = piecesOf(after, enemy).filter(piece => {
    const old: Placed = { ...piece };
    return isInDanger(after, piece) && !(before.get(piece.square)?.type === piece.type && isInDanger(before, old));
  });
  const important = attacked.filter(piece => piece.type !== 'p');
  const shown = important.length ? important : attacked;
  const check = move.san.endsWith('+') ? 'checks the king and ' : '';
  if (shown.length) add(`${check}attacks the ${listNames(shown.map(nameOf))}`, shown.map(piece => piece.square));

  if (move.piece === 'r') {
    const file = move.to[0]!;
    const pawns = after.board().flat().filter(piece => piece?.type === 'p' && piece.square[0] === file);
    const wasOnFile = move.from[0] === file;
    if (!wasOnFile && pawns.length === 0) add(`puts the rook on the open ${file}-file`);
    else if (!wasOnFile && pawns.every(piece => piece!.color === enemy)) add(`puts the rook on the half-open ${file}-file`);
  }

  if (move.piece === 'p') {
    const file = move.to.charCodeAt(0);
    const rank = Number(move.to[1]);
    const isAhead = (other: number) => (color === 'w' ? other > rank : other < rank);
    const isPassed = !piecesOf(after, enemy).some(
      piece =>
        piece.type === 'p' && Math.abs(piece.square.charCodeAt(0) - file) <= 1 && isAhead(Number(piece.square[1])),
    );
    const isFar = color === 'w' ? rank >= 5 : rank <= 4;
    if (isPassed && isFar) add('pushes the passed pawn closer to promotion');

    const king = piecesOf(after, color).find(piece => piece.type === 'k')!;
    if (isCastledKing(king) && countEscapes(before, king) === 0 && countEscapes(after, king) > 0) add('gives the king an escape square');
  }

  if (move.piece === 'k' && !move.san.startsWith('O-O')) {
    const count = after.board().flat().filter(piece => piece && !'pk'.includes(piece.type)).length;
    if (count <= 4 && distanceToCentre(move.to) < distanceToCentre(move.from)) add('brings the king closer to the centre, where it helps in an endgame');
  }
  return purposes;
}

/** In the middle, any opening move would seem to give the king room. */
const isCastledKing = ({ square, color }: Placed) => 'abcgh'.includes(square[0]!) && square[1] === (color === 'w' ? '1' : '8');

/** Free squares in front of the king that the enemy doesn't attack: the way out of a back-rank mate. */
function countEscapes(chess: Chess, king: Placed) {
  const enemy: Color = king.color === 'w' ? 'b' : 'w';
  let count = 0;
  for (const x of [-1, 0, 1]) {
    for (const y of [-1, 1]) {
      const file = king.square.charCodeAt(0) + x;
      const rank = Number(king.square[1]) + y;
      if (file < 97 || file > 104 || rank < 1 || rank > 8) continue;
      const square = `${String.fromCharCode(file)}${rank}` as Square;
      if (chess.get(square)?.color !== king.color && !chess.isAttacked(square, enemy)) count++;
    }
  }
  return count;
}

function distanceToCentre(square: Square) {
  return Math.max(Math.abs(square.charCodeAt(0) - 100.5), Math.abs(Number(square[1]) - 4.5));
}

/** The enemy pieces a move goes after, for the arrows on the board. */
export function targetsOf(fen: string, uci: string): Square[] {
  const after = new Chess(fen);
  const { color, to } = after.move(uci);
  const enemy: Color = color === 'w' ? 'b' : 'w';
  const king = piecesOf(after, enemy).find(piece => piece.type === 'k')!;
  const checked = after.attackers(king.square, color).includes(to) ? [king.square] : [];
  const attacked = purposesOf(fen, uci).flatMap(purpose => purpose.targets);
  return [...checked, ...attacked.filter(square => after.attackers(square, color).includes(to))];
}
