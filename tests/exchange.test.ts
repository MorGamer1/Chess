import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { bestCapture, sacrificedMaterial } from '../src/chess/exchange';

describe('sacrificedMaterial', () => {
  it('sees the queen offered in Legal\'s mate', () => {
    const fen = 'rn1qkbnr/ppp2p1p/3p2p1/4p3/2B1P1b1/2N2N2/PPPP1PPP/R1BQK2R w KQkq - 0 5';
    expect(sacrificedMaterial(fen, 'f3e5')).toBeGreaterThanOrEqual(2);
  });

  it('does not count an even trade', () => {
    // Knight takes knight, pawn takes back.
    const fen = 'r1bqkbnr/pppp1ppp/2n5/4N3/4P3/8/PPPP1PPP/RNBQKB1R w KQkq - 0 4';
    expect(sacrificedMaterial(fen, 'e5c6')).toBeLessThan(2);
  });

  it('does not count a defended piece', () => {
    expect(sacrificedMaterial(new Chess().fen(), 'g1f3')).toBe(0);
  });
});

describe('bestCapture', () => {
  it('ignores pinned defenders, because only legal recaptures count', () => {
    // The d7 knight guards e5 but is pinned to its king by the b5 bishop.
    const chess = new Chess('4k3/3n4/8/1B2p3/8/5N2/8/4K3 w - - 0 1');
    expect(bestCapture(chess)?.value).toBeGreaterThanOrEqual(1);
  });

  it('finds nothing when every capture loses material', () => {
    const chess = new Chess('4k3/8/3p4/4p3/8/5N2/8/4K3 w - - 0 1');
    expect(bestCapture(chess)).toBeNull();
  });
});
