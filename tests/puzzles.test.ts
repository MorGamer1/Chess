import { readFileSync } from 'node:fs';
import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { checkMove, nextLevel, pickPuzzle, THEMES, type Puzzle } from '../src/data/puzzles';

type Row = [string, string, string, number, string];
const read = (theme: string) => JSON.parse(readFileSync(`public/puzzles/${theme}.json`, 'utf8')) as Row[];
const puzzle = (id: string, rating: number): Puzzle => ({ id, rating, fen: '', solution: [], themes: [] });

describe('puzzle files', () => {
  it.each(THEMES.map(theme => theme.id))('has %s puzzles from easy to hard', theme => {
    const rows = read(theme);
    expect(rows.length).toBeGreaterThan(300);
    expect(rows[0]![3]).toBeLessThan(700);
    expect(rows.at(-1)![3]).toBeGreaterThan(2200);
    // The opponent starts and you finish, so there is always an even number of moves.
    expect(rows.every(([, , moves]) => moves.split(' ').length % 2 === 0)).toBe(true);
  });

  it('ends every mate in 1 with checkmate', () => {
    for (const [, fen, moves] of read('mateIn1')) {
      const chess = new Chess(fen);
      for (const move of moves.split(' ')) chess.move(move);
      expect(chess.isCheckmate()).toBe(true);
    }
  });
});

describe('solving', () => {
  // Two rook mates: the solution names one, the other counts as well.
  const fen = '7k/8/6K1/8/8/8/8/RR6 w - - 0 1';
  const base: Puzzle = { id: 'x', fen, solution: ['a1a8'], themes: [] };

  it('accepts the solution and any other checkmate', () => {
    expect(checkMove(base, 0, fen, 'a1a8')).toBe('right');
    expect(checkMove(base, 0, fen, 'b1b8')).toBe('right');
    expect(checkMove(base, 0, fen, 'a1a2')).toBe('wrong');
    expect(checkMove({ ...base, isOpen: true }, 0, fen, 'a1a2')).toBe('ask-engine');
  });

  it('moves your level more for surprising results', () => {
    expect(nextLevel(1000, 1400, true) - 1000).toBeGreaterThan(nextLevel(1000, 800, true) - 1000);
    expect(nextLevel(1000, 800, false)).toBeLessThan(1000);
  });

  it('picks near your level and avoids puzzles you did', () => {
    const list = Array.from({ length: 100 }, (_, i) => puzzle(String(i), 500 + i * 20));
    const pick = pickPuzzle(list, 1500, id => id === '50')!;
    expect(Math.abs(pick.rating! - 1500)).toBeLessThan(200);
    expect(pick.id).not.toBe('50');
  });
});
