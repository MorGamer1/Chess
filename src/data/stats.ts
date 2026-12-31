import { clockShare } from '../analysis/clock';
import { LABEL_ORDER } from '../analysis/labels';
import { average, PHASES, phasesOf, type Phase } from '../analysis/phases';
import type { Color, Game, Label, Review } from '../analysis/types';
import { parseGame } from '../chess/game';
import { db, type SavedGame } from './db';
import { savedReview } from './runReview';

export type ReviewedGame = { saved: SavedGame; game: Game; review: Review; color: Color };

export async function loadReviewedGames(owner: string): Promise<ReviewedGame[]> {
  const reviewed = await db.reviewedIds();
  const games = (await db.gamesOf(owner)).filter(game => reviewed.has(game.id));
  const result: ReviewedGame[] = [];
  for (const saved of games) {
    const game = parseGame(saved.pgn);
    const review = await savedReview(saved.id, game);
    if (review) result.push({ saved, game, review, color: saved.white.name.toLowerCase() === owner ? 'w' : 'b' });
  }
  return result;
}

/** 1 for a win, 0.5 for a draw, 0 for a loss. */
export function pointsOf({ saved, color }: ReviewedGame) {
  if (saved.result === '1/2-1/2') return 0.5;
  return (saved.result === '1-0') === (color === 'w') ? 1 : 0;
}

export type Row = { name: string; value: number | null; count: number };

export type Stats = ReturnType<typeof summarize>;

const CLOCK_ROWS = ['More than half the time left', 'Half to a fifth left', 'Under a fifth left'] as const;

/** Everything on the stats page, worked out from the reviewed games. */
export function summarize(games: ReviewedGame[]) {
  const labels = Object.fromEntries(LABEL_ORDER.map(label => [label, 0])) as Record<Label, number>;
  const byPhase: Record<Phase, number[]> = { opening: [], middlegame: [], endgame: [] };
  const byClock: number[][] = CLOCK_ROWS.map(() => []);
  const brilliants: { item: ReviewedGame; index: number }[] = [];
  const openings = new Map<string, { color: Color; name: string; points: number[]; accuracy: number[] }>();
  let chances = 0;
  let punished = 0;

  for (const item of games) {
    const { game, review, color } = item;
    const phases = phasesOf(game);
    const shares = clockShare(game);
    review.moves.forEach((move, i) => {
      if (game.plies[i]!.color !== color) return;
      labels[move.label]++;
      byPhase[phases[i]!].push(move.accuracy);
      const share = shares[i];
      if (share !== undefined && move.label !== 'book') byClock[share > 0.5 ? 0 : share > 0.2 ? 1 : 2]!.push(move.accuracy);
      if (move.label === 'brilliant') brilliants.push({ item, index: i });
      const mistake = review.moves[i - 1];
      if (mistake && mistake.label !== 'book' && mistake.loss > 0.1) {
        chances++;
        if (move.loss <= 0.05) punished++;
      }
    });

    // "Sicilian Defense: Najdorf Variation" counts as the Sicilian Defense.
    const name = review.opening?.split(':')[0] ?? 'Other';
    const key = `${color}/${name}`;
    const entry = openings.get(key) ?? { color, name, points: [], accuracy: [] };
    entry.points.push(pointsOf(item));
    const accuracy = review.accuracy[color];
    if (accuracy !== null) entry.accuracy.push(accuracy);
    openings.set(key, entry);
  }

  const accuracyOf = (list: ReviewedGame[]) =>
    average(list.map(({ review, color }) => review.accuracy[color]).filter(value => value !== null));
  const group = (name: string, list: ReviewedGame[]): Row => ({ name, value: accuracyOf(list), count: list.length });
  const classes = [...new Set(games.map(({ saved }) => saved.timeClass))].sort();

  return {
    points: games.map(pointsOf),
    accuracy: accuracyOf(games),
    labels,
    chances,
    punished,
    brilliants,
    phases: PHASES.map(
      (phase): Row => ({
        name: phase.charAt(0).toUpperCase() + phase.slice(1),
        value: average(byPhase[phase]),
        count: byPhase[phase].length,
      }),
    ),
    clock: CLOCK_ROWS.map((name, i): Row => ({ name, value: average(byClock[i]!), count: byClock[i]!.length })),
    colors: [
      group('White', games.filter(({ color }) => color === 'w')),
      group('Black', games.filter(({ color }) => color === 'b')),
    ],
    timeClasses: classes.map(name =>
      group(name.charAt(0).toUpperCase() + name.slice(1), games.filter(({ saved }) => saved.timeClass === name)),
    ),
    openings: [...openings.values()].sort((a, b) => b.points.length - a.points.length),
  };
}
