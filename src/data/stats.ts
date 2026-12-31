import { clockShare } from '../analysis/clock';
import { LABEL_ORDER } from '../analysis/labels';
import { IDEAS, ideaOf, type Idea } from '../analysis/ideas';
import { average, STAGES, stagesOf, type Stage } from '../analysis/phases';
import { chanceFor } from '../analysis/score';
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

const ERRORS = new Set<Label>(['mistake', 'miss', 'blunder']);

export type Row = { name: string; value: number | null; count: number };

export type StageRow = {
  name: Stage;
  moves: number;
  accuracy: number | null;
  /** Mistakes, misses and blunders in every ten moves. */
  errors: number;
  /** Points given away per game that reached this stage. A win is one point. */
  cost: number;
  /** Your average chance of scoring when the stage ends. */
  standing: number | null;
};

export type MissedMove = { gameId: string; ply: number };
export type IdeaRow = { idea: Idea; name: string; theme: string; missed: MissedMove[]; allowed: MissedMove[] };

/** From this chance of scoring on, a game counts as winning. */
const WINNING = 0.85;

export type Stats = ReturnType<typeof summarize>;

const CLOCK_ROWS = ['More than half the time left', 'Half to a fifth left', 'Under a fifth left'] as const;

/** Everything on the stats page, worked out from the reviewed games. */
export function summarize(games: ReviewedGame[]) {
  const labels = Object.fromEntries(LABEL_ORDER.map(label => [label, 0])) as Record<Label, number>;
  const stages = new Map(STAGES.map(name => [name, { accuracy: [] as number[], errors: 0, lost: 0, standing: [] as number[] }]));
  const ideas = new Map<Idea, IdeaRow>();
  const note = (idea: Idea | null, kind: 'missed' | 'allowed', move: MissedMove) => {
    if (!idea) return;
    const row = ideas.get(idea) ?? { idea, ...IDEAS[idea], missed: [], allowed: [] };
    row[kind].push(move);
    ideas.set(idea, row);
  };
  let quiet = 0; // mistakes that lose no material and miss none
  let winning = 0;
  let converted = 0;
  let losing = 0;
  let saved = 0;
  const byClock: number[][] = CLOCK_ROWS.map(() => []);
  const brilliants: { item: ReviewedGame; index: number }[] = [];
  const openings = new Map<string, { color: Color; name: string; points: number[]; accuracy: number[] }>();
  let chances = 0;
  let punished = 0;

  for (const item of games) {
    const { game, review, color } = item;
    const gameStages = stagesOf(game);
    const scoring = review.evals.map(result => chanceFor(color, result.score));
    const shares = clockShare(game);
    review.moves.forEach((move, i) => {
      if (game.plies[i]!.color !== color) return;
      labels[move.label]++;
      const name = gameStages[i]!;
      const stage = stages.get(name)!;
      stage.accuracy.push(move.accuracy);
      stage.lost += move.loss;
      const next = gameStages.findIndex((other, j) => j > i && game.plies[j]!.color === color && other !== name);
      const isLastOfStage = !game.plies.some((ply, j) => j > i && ply.color === color && gameStages[j] === name);
      if (isLastOfStage && next !== -1) stage.standing.push(scoring[i + 1]!);
      if (ERRORS.has(move.label)) {
        stage.errors++;
        const where = { gameId: item.saved.id, ply: i + 1 };
        const best = review.evals[i]!.lines[0];
        const reply = review.evals[i + 1]!.lines[0];
        const missed = best ? ideaOf(game.plies[i]!.fenBefore, best) : null;
        const allowed = reply ? ideaOf(game.plies[i]!.fenAfter, reply) : null;
        note(missed, 'missed', where);
        note(allowed, 'allowed', where);
        if (!missed && !allowed) quiet++;
      }
      const share = shares[i];
      if (share !== undefined && move.label !== 'book') byClock[share > 0.5 ? 0 : share > 0.2 ? 1 : 2]!.push(move.accuracy);
      if (move.label === 'brilliant') brilliants.push({ item, index: i });
      const mistake = review.moves[i - 1];
      if (mistake && mistake.label !== 'book' && mistake.loss > 0.1) {
        chances++;
        if (move.loss <= 0.05) punished++;
      }
    });

    // The final position is left out, because every won game ends winning.
    const played = scoring.slice(0, -1);
    if (played.some(chance => chance >= WINNING)) {
      winning++;
      if (pointsOf(item) === 1) converted++;
    }
    if (played.some(chance => chance <= 1 - WINNING)) {
      losing++;
      if (pointsOf(item) > 0) saved++;
    }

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
    stages: STAGES.map((name): StageRow => {
      const { accuracy, errors, lost, standing } = stages.get(name)!;
      const reached = games.filter(({ game, color }) => stagesOf(game).some((s, i) => s === name && game.plies[i]!.color === color));
      return {
        name,
        moves: accuracy.length,
        accuracy: average(accuracy),
        errors: accuracy.length ? (errors / accuracy.length) * 10 : 0,
        cost: reached.length ? lost / reached.length : 0,
        standing: average(standing),
      };
    }),
    ideas: [...ideas.values()].sort((a, b) => b.missed.length + b.allowed.length - a.missed.length - a.allowed.length),
    quiet,
    winning,
    converted,
    losing,
    saved,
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
