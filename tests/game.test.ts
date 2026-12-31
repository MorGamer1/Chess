import { describe, expect, it } from 'vitest';
import { gameAccuracy, moveAccuracy } from '../src/analysis/accuracy';
import { formatScore, whiteChance } from '../src/analysis/score';
import { parseGame } from '../src/chess/game';
import { findOpening } from '../src/chess/openings';
import { toSavedGame } from '../src/data/savedGame';
import { parseInfo } from '../src/engine/engine';
import { book, OPERA } from './helpers';

describe('parseGame', () => {
  it('reads moves, clocks and the final result', () => {
    const game = parseGame('[Result "0-1"]\n\n1. f3 {[%clk 0:02:59.5]} e5 2. g4 Qh4# 0-1');
    expect(game.plies.map(ply => ply.san)).toEqual(['f3', 'e5', 'g4', 'Qh4#']);
    expect(game.plies[0]!.clock).toBe(179.5);
    expect(game.finalScore).toEqual({ kind: 'over', value: -1 });
  });

  it('refuses games that are still being played', () => {
    expect(() => parseGame('[Result "*"]\n\n1. e4 e5 *')).toThrow(/no result/);
  });

  it('refuses text that is not a game', () => {
    expect(() => parseGame('1. e4 e5 2. Ke8')).toThrow(/can't be read/);
  });
});

it('names the opening', () => {
  const { name, bookMoves } = findOpening(parseGame(OPERA).plies, book);
  expect(name).toMatch(/^Philidor Defense/);
  expect(bookMoves).toBeGreaterThan(4);
});

it('turns scores into chances and text', () => {
  expect(whiteChance({ kind: 'cp', value: 0 })).toBe(0.5);
  expect(whiteChance({ kind: 'mate', value: -3 })).toBe(0);
  expect(formatScore({ kind: 'cp', value: -134 })).toBe('-1.3');
  expect(formatScore({ kind: 'mate', value: -3 })).toBe('-M3');
});

it('reads engine lines from White\'s point of view', () => {
  const line = 'info depth 9 seldepth 12 multipv 2 score cp 35 nodes 100 pv e7e5 g1f3';
  expect(parseInfo(line, 'b')).toEqual({
    depth: 9, rank: 2, score: { kind: 'cp', value: -35 }, pv: ['e7e5', 'g1f3'],
  });
  expect(parseInfo('info depth 9 score cp 35 lowerbound pv e7e5', 'b')).toBeNull();
});

it('gives 100 for a perfect game and less for a blunder', () => {
  expect(moveAccuracy(0)).toBeCloseTo(100, 0);
  const perfect = gameAccuracy([0.5, 0.5, 0.5], [{ color: 'w', accuracy: 100 }, { color: 'b', accuracy: 100 }]);
  expect(perfect).toEqual({ w: 100, b: 100 });
  const { w, b } = gameAccuracy([0.5, 0.5, 0.9], [{ color: 'w', accuracy: 100 }, { color: 'b', accuracy: moveAccuracy(0.4) }]);
  expect(w).toBe(100);
  expect(b).toBeLessThan(30);
});

it('skips variants and unfinished games from Chess.com', () => {
  const game = {
    url: 'https://www.chess.com/game/live/1', uuid: 'a', rules: 'chess', time_class: 'blitz', end_time: 1,
    white: { username: 'A' }, black: { username: 'B' }, pgn: '[Result "1-0"]\n\n1. e4 1-0',
  };
  expect(toSavedGame('a', game)?.id).toBe('a-a');
  expect(toSavedGame('a', { ...game, rules: 'chess960' })).toBeNull();
  expect(toSavedGame('a', { ...game, pgn: '[Result "*"]\n\n1. e4 *' })).toBeNull();
});
