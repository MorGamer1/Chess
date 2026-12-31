import { Chess } from 'chess.js';
import { bestCapture, PIECE_NAME } from '../chess/exchange';
import { chanceFor } from './score';
import type { Label, Ply, PositionEval } from './types';

/** Turns engine moves like "g1f3" into the notation players read, "Nf3". */
export function toSan(fen: string, moves: string[], limit = 8): string[] {
  const chess = new Chess(fen);
  const result: string[] = [];
  for (const uci of moves.slice(0, limit)) {
    try {
      result.push(chess.move(uci).san);
    } catch {
      break;
    }
  }
  return result;
}

function standing(chance: number) {
  if (chance >= 0.9) return 'completely winning';
  if (chance > 0.65) return 'clearly better';
  if (chance > 0.55) return 'slightly better';
  if (chance >= 0.45) return 'level';
  if (chance >= 0.35) return 'slightly worse';
  if (chance > 0.1) return 'clearly worse';
  return 'losing';
}

/** One or two plain sentences about why the move got its label. */
export function explain(label: Label, ply: Ply, before: PositionEval, after: PositionEval): string {
  const chance = chanceFor(ply.color, after.score);
  const player = ply.color === 'w' ? 'White' : 'Black';
  const opponent = ply.color === 'w' ? 'Black' : 'White';
  const winner = ply.color === 'w' ? 1 : -1; // turns scores to the player's side
  const best = before.lines[0];
  const bestSan = best ? toSan(ply.fenBefore, best.pv, 1)[0] : undefined;
  const answer = toSan(ply.fenAfter, after.lines[0]?.pv ?? [], 1)[0];

  if (after.score.kind === 'over') {
    return after.score.value === 0 ? 'The game ends in a draw here.' : 'Checkmate.';
  }
  switch (label) {
    case 'book':
      return 'A known opening move.';
    case 'forced':
      return 'The only legal move.';
    case 'brilliant':
      return after.score.kind === 'mate'
        ? `Gives up material and forces mate in ${Math.abs(after.score.value)}.`
        : `Gives up material, and it works: ${player} is ${standing(chance)}.`;
    case 'great': {
      const second = before.lines[1];
      return second
        ? `The only move. Anything else leaves ${player} ${standing(chanceFor(ply.color, second.score))}.`
        : 'The only good move.';
    }
    case 'best':
    case 'excellent':
      return after.score.kind === 'mate' && after.score.value * winner > 0
        ? `Mate in ${Math.abs(after.score.value)} from here.`
        : `${player} is ${standing(chance)}.`;
    case 'tricky':
      return `${bestSan ?? 'Another move'} was a little better, but now only ${answer ?? 'one move'} is a good answer for ${opponent}, and it isn't the obvious one.`;
  }

  // The weaker moves: say what went wrong, then what was better.
  const reasons: string[] = [];
  if (after.score.kind === 'mate' && after.score.value * winner < 0) {
    reasons.push(`Allows mate in ${Math.abs(after.score.value)}, starting with ${answer}.`);
  } else if (best?.score.kind === 'mate' && best.score.value * winner > 0) {
    reasons.push(`Misses mate in ${Math.abs(best.score.value)}.`);
  } else {
    const free = bestCapture(new Chess(ply.fenAfter), false);
    const reply = after.lines[0]?.pv[0];
    if (label !== 'good' && free && free.value >= 2 && free.move.lan === reply) {
      reasons.push(`Lets ${opponent} win the ${PIECE_NAME[free.move.captured!]} with ${free.move.san}.`);
    } else {
      const chanceToTake = bestCapture(new Chess(ply.fenBefore), false);
      if (chanceToTake && chanceToTake.value >= 2 && chanceToTake.move.lan === best?.pv[0]) {
        reasons.push(`Passes up a ${PIECE_NAME[chanceToTake.move.captured!]} that was there to win.`);
      } else {
        reasons.push(`${player} is now ${standing(chance)}.`);
      }
    }
  }
  if (bestSan) reasons.push(`Best was ${bestSan}.`);
  return reasons.join(' ');
}
