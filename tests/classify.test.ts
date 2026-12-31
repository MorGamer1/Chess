import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { classify, lossOf, type MoveContext } from '../src/analysis/classify';
import type { EngineLine, Ply, PositionEval } from '../src/analysis/types';

function play(fen: string, uci: string): Ply {
  const move = new Chess(fen).move(uci);
  return { color: move.color, moveNumber: 1, san: move.san, uci, fenBefore: fen, fenAfter: move.after };
}

/** An evaluation from [centipawns for White, best move] pairs. */
function evaluation(...lines: [number, string][]): PositionEval {
  const list: EngineLine[] = lines.map(([value, move]) => ({ score: { kind: 'cp', value }, pv: [move] }));
  return { depth: 15, lines: list, score: list[0]!.score };
}

function label(ply: Ply, before: PositionEval, after: PositionEval, extra: Partial<MoveContext> = {}) {
  const context = { ply, before, after, previousLoss: 0, isBook: false, rating: 1500, ...extra };
  return classify(context, lossOf(ply, before, after));
}

const QUIET = 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3';

describe('classify', () => {
  const move = play(QUIET, 'b1c3');
  const before = evaluation([30, 'f1b5'], [25, 'f1c4']);

  it.each([
    [25, 'excellent'],
    [-10, 'good'],
    [-60, 'inaccuracy'],
    [-120, 'mistake'],
    [-400, 'blunder'],
  ])('labels a drop from +0.3 to %i centipawns as %s', (after, expected) => {
    expect(label(move, before, evaluation([after, 'g8f6'], [after + 10, 'f8c5']))).toBe(expected);
  });

  it('puts book, forced and best first', () => {
    const after = evaluation([25, 'g8f6'], [30, 'f8c5']);
    expect(label(move, before, after, { isBook: true })).toBe('book');
    expect(label(play(QUIET, 'f1b5'), before, after)).toBe('best');
    const onlyMove = play('k7/8/1K6/8/8/8/8/1R6 b - - 0 1', 'a8b8');
    expect(label(onlyMove, evaluation([900, 'a8b8']), evaluation([900, 'b1h1']))).toBe('forced');
  });

  it('calls the only move that keeps the balance great', () => {
    const only = evaluation([20, 'f1b5'], [-250, 'f1c4']);
    expect(label(play(QUIET, 'f1b5'), only, evaluation([20, 'a7a6'], [30, 'g8f6']))).toBe('great');
  });

  it('calls a wasted chance a miss, but a losing one a blunder', () => {
    const winning = evaluation([400, 'f1b5'], [380, 'f1c4']);
    const extra = { previousLoss: 0.3 };
    expect(label(move, winning, evaluation([0, 'g8f6'], [10, 'f8c5']), extra)).toBe('miss');
    expect(label(move, winning, evaluation([-500, 'g8f6'], [-490, 'f8c5']), extra)).toBe('blunder');
  });

  it('calls a slightly worse move tricky when only one quiet answer works', () => {
    const trap = evaluation([-10, 'g8f6'], [250, 'f8c5']);
    expect(label(move, before, trap)).toBe('tricky');
    const harmless = evaluation([-10, 'g8f6'], [0, 'f8c5']);
    expect(label(move, before, harmless)).toBe('good');
  });

  it('works the same for Black', () => {
    const black = play(move.fenAfter, 'g8f6');
    const start = evaluation([-30, 'f8c5'], [-20, 'g7g6']);
    expect(label(black, start, evaluation([400, 'f1b5'], [390, 'f1c4']))).toBe('blunder');
  });
});
