import { describe, expect, it } from 'vitest';
import { clockShare, formatSeconds, timeSpent } from '../src/analysis/clock';
import { describeIdea } from '../src/analysis/explain';
import { phasesOf } from '../src/analysis/phases';
import { playedLike } from '../src/analysis/playedLike';
import { parseGame } from '../src/chess/game';
import { findFork, materialSwing, passMove } from '../src/chess/tactics';
import { OPERA } from './helpers';

const FORK = '4k3/8/8/3N4/8/8/8/r3K3 w - - 0 1'; // not a fork yet, White is in check
const ROYAL_FORK = 'r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1';

describe('tactics', () => {
  it('sees a knight fork of king and rook', () => {
    expect(findFork(ROYAL_FORK, 'd5c7')).toEqual(expect.arrayContaining(['king', 'rook']));
    expect(findFork(ROYAL_FORK, 'd5f4')).toEqual([]);
  });

  it('counts a won rook, but not half a trade', () => {
    expect(materialSwing(ROYAL_FORK, ['d5c7', 'e8d7', 'c7a8', 'd7c6'], 'w')).toBe(5);
    const trade = '3qk3/8/8/8/8/8/8/3QK3 w - - 0 1';
    expect(materialSwing(trade, ['d1d8', 'e8d8', 'e1e2'], 'w')).toBe(0);
    expect(materialSwing(trade, ['d1d8'], 'w')).toBe(0);
  });

  it('passes the move to look for threats, except in check', () => {
    expect(passMove(ROYAL_FORK)?.split(' ')[1]).toBe('b');
    expect(passMove(FORK)).toBeNull();
  });

  it('puts the idea of a move into words', () => {
    expect(describeIdea(ROYAL_FORK, ['d5c7', 'e8d7', 'c7a8', 'd7c6'])).toMatch(/^Nc7\+ attacks the .* and .* at once\.$/);
    const mateInTwo = '6k1/5ppp/8/8/8/8/1R6/RK6 w - - 0 1';
    expect(describeIdea(mateInTwo, ['a1a8'])).toBe('Ra8# is checkmate.');
    expect(describeIdea(mateInTwo, ['b2b3', 'h7h6', 'a1a8', 'g8h7'])).not.toMatch(/mate/);
  });
});

describe('clock', () => {
  const game = parseGame(
    '[TimeControl "180+2"]\n[Result "1-0"]\n\n1. e4 {[%clk 0:02:58]} e5 {[%clk 0:03:00]} 2. Nf3 {[%clk 0:01:30]} 1-0',
  );
  it('works out the time spent, with the increment', () => {
    expect(timeSpent(game)).toEqual([4, 2, 90]);
    expect(clockShare(game)[2]).toBeCloseTo(178 / 180);
    expect(timeSpent(parseGame(OPERA)).every(value => value === undefined)).toBe(true);
  });
  it('writes seconds the way people read them', () => {
    expect(formatSeconds(3.24)).toBe('3.2s');
    expect(formatSeconds(95)).toBe('1m 35s');
    expect(formatSeconds(119.7)).toBe('2m 0s');
    expect(formatSeconds(59.8)).toBe('1m 0s');
  });
});

describe('phases and rating', () => {
  it('starts in the opening and never goes back', () => {
    const order = ['opening', 'middlegame', 'endgame'];
    const phases = phasesOf(parseGame(OPERA)).map(phase => order.indexOf(phase));
    expect(phases[0]).toBe(0);
    expect(phases).toEqual([...phases].sort());
    expect(phases.at(-1)).toBeGreaterThan(0);
  });
  it('gives higher ratings to more accurate games', () => {
    expect(playedLike(null)).toBeNull();
    const ratings = [40, 60, 80, 90, 100].map(value => playedLike(value)!);
    expect(ratings).toEqual([...ratings].sort((a, b) => a - b));
    expect(playedLike(87, 1000)).toBe(1450);
  });
});
