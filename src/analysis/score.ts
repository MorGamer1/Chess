import type { Color, Score } from './types';

/**
 * Chance of scoring for White, from 0 (Black wins) to 1 (White wins).
 * The curve for centipawns is the one Lichess publishes, fitted on real games:
 * https://lichess.org/page/accuracy
 */
export function whiteChance(score: Score): number {
  if (score.kind === 'over') return (score.value + 1) / 2;
  if (score.kind === 'mate') return score.value > 0 ? 1 : 0;
  return 1 / (1 + Math.exp(-0.00368208 * score.value));
}

/** The same chance, seen by one of the players. */
export function chanceFor(color: Color, score: Score): number {
  const white = whiteChance(score);
  return color === 'w' ? white : 1 - white;
}

/** Text for the evaluation bar and lists: "+1.3", "M4", "-M2", "1-0". */
export function formatScore(score: Score): string {
  if (score.kind === 'over') {
    return score.value === 1 ? '1-0' : score.value === -1 ? '0-1' : '½-½';
  }
  if (score.kind === 'mate') {
    return `${score.value < 0 ? '-' : ''}M${Math.abs(score.value)}`;
  }
  const pawns = score.value / 100;
  const text = Math.abs(pawns).toFixed(Math.abs(pawns) >= 10 ? 0 : 1);
  if (Number(text) === 0) return '0.0';
  return `${pawns > 0 ? '+' : '-'}${text}`;
}
