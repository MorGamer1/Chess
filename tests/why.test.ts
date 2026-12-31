import { expect, it } from 'vitest';
import { describeThreat, isStopped, whyBad, whyGood } from '../src/analysis/why';
import { purposesOf, targetsOf } from '../src/chess/purpose';

const texts = (fen: string, uci: string) => purposesOf(fen, uci).map(purpose => purpose.text);

it('sees what a quiet move does', () => {
  expect(texts('4k3/8/8/3p4/4N3/8/8/4K3 w - - 0 1', 'e4c3')).toEqual(['moves the knight out of danger', 'attacks the pawn on d5']);
  expect(texts('4k3/8/8/8/1b6/8/3N4/4K2R w K - 0 1'.replace('3N4', 'P2N4'), 'a2a3')).toContain('attacks the bishop on b4');
  expect(texts('r5k1/5ppp/8/8/8/8/5PPP/3R2K1 b - - 0 1', 'h7h6')).toContain('gives the king an escape square');
  expect(texts('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 'e2e4')).toEqual([]);
  expect(texts('4k3/8/8/8/8/8/PP6/R3K3 w - - 0 1', 'a1d1')).toContain('puts the rook on the open d-file');
  expect(texts('4k3/8/8/3P4/8/8/8/4K3 w - - 0 1', 'd5d6')[0]).toMatch(/passed pawn/);
  expect(texts('4k3/8/8/4r3/8/8/8/4K2R w - - 0 1', 'e1f2')).toContain('gets the king out of check');
});

it('points arrows at what a move attacks', () => {
  expect(targetsOf('r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1', 'd5c7').sort()).toEqual(['a8', 'e8']);
});

it('explains a move by what it prepares', () => {
  const fen = 'r3k3/7p/8/8/8/2N5/8/4K3 w - - 0 1';
  const reasons = whyGood(fen, ['c3b5', 'h7h6', 'b5c7', 'e8d7', 'c7a8']);
  expect(reasons.join(' ')).toMatch(/After h6, Nc7\+ attacks/);
  expect(whyGood('4k3/8/8/8/8/8/4P3/4K3 w - - 0 1', ['e2e3'])).toHaveLength(1);
});

it('explains what a wrong move allows', () => {
  const fen = 'r3k3/8/8/8/8/2n5/8/4K2R b - - 0 1';
  const after = { depth: 12, score: { kind: 'cp' as const, value: 100 }, lines: [{ score: { kind: 'cp' as const, value: 100 }, pv: ['h1h8', 'e8d7', 'h8a8', 'd7c7'] }] };
  expect(whyBad(fen, 'c3b5', after)).toBe('Black loses a rook after Rh8+.');
  const mate = { depth: 12, score: { kind: 'mate' as const, value: 2 }, lines: [{ score: { kind: 'mate' as const, value: 2 }, pv: ['h1h8'] }] };
  expect(whyBad(fen, 'c3b5', mate)).toBe('It allows mate in 2, starting with Rh8+.');
});

it('names a threat and knows when it is stopped', () => {
  // The black rook wants to take the knight on a4.
  const passed = 'r3k3/8/8/8/N7/8/1P6/4K3 b - - 0 1';
  const line = { score: { kind: 'cp' as const, value: -300 }, pv: ['a8a4', 'e1e2', 'e8e7'] };
  expect(describeThreat(passed, line)).toBe('Black threatens Rxa4, which wins a piece.');
  const fen = passed.replace(' b ', ' w ');
  expect(isStopped(fen, ['b2b3'], line.pv)).toBe(true);
  expect(isStopped(fen, ['a4c3'], line.pv)).toBe(true);
  expect(isStopped(fen, ['e1e2'], line.pv)).toBe(false);
});

it("doesn't call taking back a gain", () => {
  const fen = '4k3/8/8/8/3r4/4P3/3R4/4K3 w - - 0 1';
  expect(whyGood(fen, ['e3d4']).join(' ')).toMatch(/wins a rook/);
  const even = '3rk3/8/8/8/3r4/8/8/3RK3 w - - 0 1';
  expect(whyGood(even, ['d1d4', 'd8d4', 'e1e2'])[0]).toBe('Rxd4 trades rooks.');
});

it('sees what a puzzle wins with its last move', () => {
  const fen = 'r3k3/8/8/8/Q7/8/8/4K3 w - - 0 1'.replace('Q7', '8').replace('8/4K3', '3Q4/4K3');
  expect(whyGood(fen, ['d2e3', 'e8d8', 'e3b6']).join(' ')).toMatch(/gives check|checks the king/);
  const fork = 'r3k3/8/8/8/8/8/6Q1/4K3 w - - 0 1';
  expect(whyGood(fork, ['g2a8'])[0]).toBe('Qxa8+ wins a rook.');
});
