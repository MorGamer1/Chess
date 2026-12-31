import { Chess } from 'chess.js';
import { bestCapture, sacrificedMaterial } from '../chess/exchange';
import { chanceFor } from './score';
import type { Color, Label, Ply, PositionEval } from './types';

/*
 * The labels follow the rules Chess.com publishes:
 * https://support.chess.com/en/articles/8572705
 *
 * Their exact formula is private, so the numbers marked "our choice" are ours.
 * Everything is measured in "chance of scoring" from 0 to 1 instead of pawns,
 * because losing one pawn matters in an equal game and not in a won one.
 */
const EXCELLENT = 0.02;
const GOOD = 0.05;
const INACCURACY = 0.1;
const MISTAKE = 0.2;

export type MoveContext = {
  ply: Ply;
  previous?: Ply;
  /** What the opponent's previous move gave away, 0 when it was fine. */
  previousLoss: number;
  before: PositionEval;
  after: PositionEval;
  isBook: boolean;
  /** The player's rating. Rules are more generous for newer players. */
  rating: number;
};

const other = (color: Color): Color => (color === 'w' ? 'b' : 'w');

/** Chance given away by a move. Playing the engine's first choice costs 0. */
export function lossOf(ply: Ply, before: PositionEval, after: PositionEval): number {
  if (before.lines[0]?.pv[0] === ply.uci) return 0;
  return Math.max(0, chanceFor(ply.color, before.score) - chanceFor(ply.color, after.score));
}

/** 0 = losing, 1 = level, 2 = winning (our choice of borders). */
function outcome(chance: number) {
  return chance < 0.35 ? 0 : chance <= 0.65 ? 1 : 2;
}

/** How much better a move must be than the next one to stand out (our choice). */
function gapFor(rating: number) {
  return rating < 1400 ? 0.1 : 0.15;
}

function isRecapture(ply: Ply, previous: Ply | undefined) {
  return (
    previous !== undefined &&
    previous.san.includes('x') &&
    ply.san.includes('x') &&
    previous.uci.slice(2, 4) === ply.uci.slice(2, 4)
  );
}

/** A piece stepping back towards its own side, without a capture or check. */
function isRetreat(ply: Ply) {
  if (/^[a-h]/.test(ply.san) || /[x+#]/.test(ply.san)) return false;
  const step = Number(ply.uci[3]) - Number(ply.uci[1]);
  return ply.color === 'w' ? step < 0 : step > 0;
}

function isBrilliant({ ply, before, after, rating }: MoveContext, loss: number) {
  const now = chanceFor(ply.color, after.score);
  if (ply.san.startsWith('K') || ply.san.startsWith('O')) return false; // kings can't be offered
  if (loss > EXCELLENT || now < 0.4) return false; // must work, and not leave a bad position

  // A sacrifice doesn't shine if another move was already winning easily.
  const alternative = before.lines.find(line => line.pv[0] !== ply.uci);
  if (alternative) {
    const best = before.lines[0]!.score;
    const newMate = best.kind === 'mate' && alternative.score.kind !== 'mate';
    const limit = newMate ? 0.98 : rating < 1400 ? 0.9 : 0.85; // our choice
    if (chanceFor(ply.color, alternative.score) > limit) return false;
  }
  return sacrificedMaterial(ply.fenBefore, ply.uci) >= 2;
}

function isGreat({ ply, previous, before, rating }: MoveContext) {
  const [best, second] = before.lines;
  if (!best || !second || best.pv[0] !== ply.uci) return false;
  if (isRecapture(ply, previous) || ply.san.endsWith('#')) return false;

  const bestChance = chanceFor(ply.color, best.score);
  const secondChance = chanceFor(ply.color, second.score);
  if (bestChance - secondChance < gapFor(rating)) return false;
  if (outcome(bestChance) <= outcome(secondChance)) return false;

  // Taking a piece that was left for free is good, but anyone would see it.
  const free = bestCapture(new Chess(ply.fenBefore), false);
  return !(free && free.value >= 2 && free.move.to === ply.uci.slice(2, 4));
}

/**
 * Tricky: slightly inferior, but the opponent has one good answer and it isn't
 * the natural one. We call an answer natural when it takes something for free.
 * So a move is tricky when any other answer costs a lot, and either:
 *  - it offers a piece, or
 *  - there is something to grab and grabbing it is wrong, or
 *  - the only good answer is a quiet move.
 */
function isTricky({ ply, previous, after, rating }: MoveContext, loss: number) {
  if (loss <= EXCELLENT || loss > INACCURACY) return false;
  if (isRecapture(ply, previous) || isRetreat(ply)) return false;

  const [answer, nextBest] = after.lines;
  if (!answer || !nextBest) return false;
  const opponent = other(ply.color);
  const costOfMissing = chanceFor(opponent, answer.score) - chanceFor(opponent, nextBest.score);
  if (costOfMissing < gapFor(rating)) return false;
  if (sacrificedMaterial(ply.fenBefore, ply.uci) >= 2) return true;

  const position = new Chess(ply.fenAfter);
  const replies = position.moves({ verbose: true });
  if (replies.length <= 3) return false; // few options are easy to check
  const bait = bestCapture(position);
  if (bait) return bait.move.lan !== answer.pv[0];
  const reply = replies.find(move => move.lan === answer.pv[0]);
  return reply !== undefined && !reply.captured && !reply.san.includes('+');
}

/**
 * Miss: the opponent has just gone wrong, and this move lets them off. When it
 * also leaves the player losing, it is a mistake or blunder of its own.
 */
function isMiss({ ply, before, after, previousLoss }: MoveContext, loss: number) {
  if (previousLoss < INACCURACY || loss < INACCURACY) return false;
  const had = chanceFor(ply.color, before.score);
  const has = chanceFor(ply.color, after.score);
  return outcome(had) === 2 && outcome(has) >= 1;
}

export function classify(context: MoveContext, loss: number): Label {
  const { ply, before, after, isBook } = context;
  if (isBook) return 'book';
  if (new Chess(ply.fenBefore).moves().length === 1) return 'forced';
  if (isBrilliant(context, loss)) return 'brilliant';
  if (isGreat(context)) return 'great';

  const isMate = after.score.kind === 'over' && after.score.value !== 0;
  if (isMate || before.lines[0]?.pv[0] === ply.uci) return 'best';
  if (isTricky(context, loss)) return 'tricky';
  if (isMiss(context, loss)) return 'miss';
  if (loss <= EXCELLENT) return 'excellent';
  if (loss <= GOOD) return 'good';
  if (loss <= INACCURACY) return 'inaccuracy';
  if (loss <= MISTAKE) return 'mistake';
  return 'blunder';
}
