import { findOpening, type OpeningBook } from '../chess/openings';
import { gameAccuracy, moveAccuracy } from './accuracy';
import { classify, lossOf } from './classify';
import { explain } from './explain';
import { whiteChance } from './score';
import type { Game, PositionEval, Review } from './types';

/** Raise this when the labelling rules change. Saved games are relabelled. */
export const REVIEW_VERSION = 1;

const DEFAULT_RATING = 1500;

/** Turns the engine's raw numbers into labels, notes and accuracy. */
export function buildReview(game: Game, evals: PositionEval[], book: OpeningBook, depth: number): Review {
  const { bookMoves, name } = findOpening(game.plies, book);
  const rating = {
    w: Number(game.headers.WhiteElo) || DEFAULT_RATING,
    b: Number(game.headers.BlackElo) || DEFAULT_RATING,
  };

  let previousLoss = 0;
  const moves = game.plies.map((ply, i) => {
    const before = evals[i]!;
    const after = evals[i + 1]!;
    const isBook = i < bookMoves;
    const loss = lossOf(ply, before, after);
    const context = {
      ply,
      previous: game.plies[i - 1],
      previousLoss,
      before,
      after,
      isBook,
      rating: rating[ply.color],
    };
    const label = classify(context, loss);
    previousLoss = isBook ? 0 : loss;
    return { label, loss, accuracy: moveAccuracy(loss), note: explain(label, ply, before, after) };
  });

  const accuracy = gameAccuracy(
    evals.map(item => whiteChance(item.score)),
    moves.map((move, i) => ({ color: game.plies[i]!.color, accuracy: move.accuracy })),
  );
  return { version: REVIEW_VERSION, depth, evals, moves, accuracy, opening: name };
}
