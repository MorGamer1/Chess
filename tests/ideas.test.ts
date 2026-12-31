import { expect, it } from 'vitest';
import { ideaOf } from '../src/analysis/ideas';
import { STAGES, stagesOf } from '../src/analysis/phases';
import { parseGame } from '../src/chess/game';
import { OPERA } from './helpers';

const cp = (pv: string) => ({ score: { kind: 'cp' as const, value: 300 }, pv: pv.split(' ') });

it.each([
  ['a fork', 'fork', 'r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1', cp('d5c7 e8d7 c7a8 d7c6')],
  ['a skewer', 'skewer', '3q4/8/8/3k4/8/8/8/R3K3 w - - 0 1', cp('a1d1 d5e6 d1d8 e6e7 d8d1 e7e6')],
  ['a pin', 'pin', '4k3/8/8/4q3/8/8/8/R5K1 w - - 0 1', cp('a1e1 e8d7 e1e5 d7d6 e5e1 d6d5')],
  ['a free piece', 'freePiece', '4k3/8/8/3n4/8/8/8/3RK3 w - - 0 1', cp('d1d5 e8e7 d5d1 e7e6')],
  ['a fork one move later', 'fork', 'r3k3/7p/8/8/8/2N5/8/4K3 w - - 0 1', cp('c3b5 h7h6 b5c7 e8d7 c7a8 d7c6')],
  ['nothing', null, '4k3/8/8/3n4/8/8/8/3RK3 w - - 0 1', cp('e1f2 e8e7')],
  ['a discovered attack', 'discovered', '4q1k1/8/8/8/4B3/8/8/4R1K1 w - - 0 1', cp('e4h7 g8h7 e1e8 h7g6')],
] as const)('sees %s', (_, idea, fen, line) => {
  expect(ideaOf(fen, line)).toBe(idea);
});

it('sees mate only for the side to move', () => {
  const fen = '6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1';
  expect(ideaOf(fen, { score: { kind: 'mate', value: 1 }, pv: ['a1a8'] })).toBe('mate');
  expect(ideaOf(fen, { score: { kind: 'mate', value: -3 }, pv: ['g1f1'] })).toBeNull();
});

it('goes through the stages in order', () => {
  const order = stagesOf(parseGame(OPERA)).map(stage => STAGES.indexOf(stage));
  expect(order[0]).toBe(0);
  expect(order).toEqual([...order].sort());
});
