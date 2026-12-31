import { Chess, type Move, type PieceSymbol } from 'chess.js';

/** Piece values in pawns. The king is never captured, so it has no price. */
export const PIECE_VALUE: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

export const PIECE_NAME: Record<PieceSymbol, string> = {
  p: 'pawn',
  n: 'knight',
  b: 'bishop',
  r: 'rook',
  q: 'queen',
  k: 'king',
};

/**
 * What a capture is worth once both sides have taken back on that square as
 * long as it pays off. Positive means the capture wins material. Only legal
 * moves are used, so pinned pieces don't count as defenders.
 */
export function exchangeValue(chess: Chess, capture: Move): number {
  const gained = capture.captured ? PIECE_VALUE[capture.captured] : 0;
  chess.move(capture);
  const recapture = chess
    .moves({ verbose: true })
    .filter(move => move.to === capture.to && move.captured)
    .sort((a, b) => PIECE_VALUE[a.piece] - PIECE_VALUE[b.piece])[0];
  const reply = recapture ? Math.max(0, exchangeValue(chess, recapture)) : 0;
  chess.undo();
  return gained - reply;
}

/** The capture that wins the most material for the side to move, if any. */
export function bestCapture(chess: Chess, includePawns = true) {
  let best: { move: Move; value: number } | null = null;
  for (const move of chess.moves({ verbose: true })) {
    if (!move.captured || (!includePawns && move.captured === 'p')) continue;
    const value = exchangeValue(chess, move);
    if (value > 0 && (!best || value > best.value)) best = { move, value };
  }
  return best;
}

/**
 * How much material a move offers: what the opponent can win by taking a piece,
 * minus what the move itself captured and what can be won back elsewhere.
 * 2 or more is a real sacrifice (rook for bishop, or a whole piece).
 */
export function sacrificedMaterial(fenBefore: string, uci: string): number {
  const chess = new Chess(fenBefore);
  const played = chess.move(uci);
  if (chess.isGameOver()) return 0;

  let most = 0;
  for (const capture of chess.moves({ verbose: true })) {
    if (!capture.captured || capture.captured === 'p') continue;
    // A pawn that just promoted only costs a pawn when it is taken.
    if (played.promotion && capture.to === played.to) continue;
    const lost = exchangeValue(chess, capture);
    if (lost <= most) continue;

    chess.move(capture);
    const winBack = chess
      .moves({ verbose: true })
      .filter(move => move.captured && move.to !== capture.to)
      .reduce((value, move) => Math.max(value, exchangeValue(chess, move)), 0);
    chess.undo();

    const paid = played.captured ? PIECE_VALUE[played.captured] : 0;
    most = Math.max(most, lost - paid - winBack);
  }
  return most;
}
