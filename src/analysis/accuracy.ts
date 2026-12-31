import type { Color } from './types';

/**
 * Accuracy as Lichess publishes it (https://lichess.org/page/accuracy).
 * Chess.com keeps its own formula private, so the numbers will differ a little.
 */
export function moveAccuracy(loss: number): number {
  const value = 103.1668 * Math.exp(-0.04354 * loss * 100) - 3.1669;
  return Math.min(100, Math.max(0, value));
}

function clamp(value: number, low: number, high: number) {
  return Math.min(high, Math.max(low, value));
}

function deviation(values: number[]) {
  const mean = values.reduce((sum, v) => sum + v, 0) / values.length;
  return Math.sqrt(values.reduce((sum, v) => sum + (v - mean) ** 2, 0) / values.length);
}

/**
 * Accuracy of a whole game for each player. Moves in tense moments (where the
 * chances swing a lot) weigh more than moves in quiet ones.
 *
 * @param chances White's chance of scoring in each position (0 to 1)
 * @param moves   who moved and how accurate the move was
 */
export function gameAccuracy(
  chances: number[],
  moves: { color: Color; accuracy: number }[],
): Record<Color, number | null> {
  const percents = chances.map(chance => chance * 100);
  const size = Math.min(clamp(Math.floor(moves.length / 10), 2, 8), percents.length);

  // One window per move; the first few moves share the opening window.
  const windows: number[][] = [];
  for (let i = 0; i < size - 2; i++) windows.push(percents.slice(0, size));
  for (let i = 0; i + size <= percents.length; i++) windows.push(percents.slice(i, i + size));
  const weights = windows.map(window => clamp(deviation(window), 0.5, 12));

  function forPlayer(color: Color) {
    const own = moves
      .map((move, i) => ({ ...move, weight: weights[i] ?? 0.5 }))
      .filter(move => move.color === color);
    if (own.length === 0) return null;
    const totalWeight = own.reduce((sum, m) => sum + m.weight, 0);
    const weighted = own.reduce((sum, m) => sum + m.accuracy * m.weight, 0) / totalWeight;
    const harmonic = own.length / own.reduce((sum, m) => sum + 1 / Math.max(m.accuracy, 1), 0);
    return (weighted + harmonic) / 2;
  }

  return { w: forPlayer('w'), b: forPlayer('b') };
}
