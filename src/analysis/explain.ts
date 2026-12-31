import { Chess } from 'chess.js';
import { PIECE_NAME } from '../chess/exchange';
import { purposesOf } from '../chess/purpose';
import { findFork, materialSwing, nameMaterial } from '../chess/tactics';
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

export function standing(chance: number) {
  if (chance >= 0.9) return 'completely winning';
  if (chance > 0.65) return 'clearly better';
  if (chance > 0.55) return 'slightly better';
  if (chance >= 0.45) return 'level';
  if (chance >= 0.35) return 'slightly worse';
  if (chance > 0.1) return 'clearly worse';
  return 'losing';
}

export const joinNames = (names: string[]) => `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;

/** What a sound move is for, in one sentence, or '' when nothing stands out. */
export function describeIdea(fen: string, line: string[]): string {
  const uci = line[0];
  if (!uci) return '';
  const chess = new Chess(fen);
  const move = chess.move(uci);
  const gain = materialSwing(fen, line, move.color);
  const fork = findFork(fen, uci);

  if (chess.isCheckmate()) return `${move.san} is checkmate.`;
  if (line.length % 2 === 1 && toSan(fen, line, line.length).at(-1)?.endsWith('#')) {
    return `${move.san} forces mate in ${(line.length + 1) / 2}.`;
  }
  if (fork.length && gain > 0) return `${move.san} attacks the ${joinNames(fork)} at once.`;
  if (gain >= 2) return `${move.san} wins ${nameMaterial(gain)}.`;
  if (move.san.startsWith('O-O')) return `${move.san} brings the king to safety and a rook into play.`;
  if (move.promotion) return `${move.san} promotes the pawn.`;
  if (gain === 1) return `${move.san} wins a pawn.`;
  if (move.captured && line[1]?.slice(2, 4) === move.to) {
    return move.captured === move.piece
      ? `${move.san} trades ${PIECE_NAME[move.piece]}s.`
      : `${move.san} takes the ${PIECE_NAME[move.captured]}, and ${move.color === 'w' ? 'Black' : 'White'} takes back.`;
  }
  if (move.captured) return `${move.san} takes the ${PIECE_NAME[move.captured]}.`;
  const isHomeRank = move.from[1] === (move.color === 'w' ? '1' : '8');
  if ((move.piece === 'n' || move.piece === 'b') && isHomeRank && Number(fen.split(' ')[5]) <= 15) {
    return `${move.san} develops the ${PIECE_NAME[move.piece]}.`;
  }
  if (move.piece === 'p' && /[de][45]/.test(move.to) && Number(fen.split(' ')[5]) <= 12) {
    return `${move.san} claims space in the centre.`;
  }
  const [purpose] = purposesOf(fen, uci);
  if (purpose) return `${move.san} ${purpose.text}.`;
  if (move.san.endsWith('+')) return `${move.san} gives check.`;
  return '';
}

/** A few plain sentences about why the move got its label. */
export function explain(label: Label, ply: Ply, before: PositionEval, after: PositionEval): string {
  const chance = chanceFor(ply.color, after.score);
  const player = ply.color === 'w' ? 'White' : 'Black';
  const opponent = ply.color === 'w' ? 'Black' : 'White';
  const winner = ply.color === 'w' ? 1 : -1; // turns scores to the player's side
  const best = before.lines[0];
  const bestSan = best ? toSan(ply.fenBefore, best.pv, 1)[0] : undefined;
  const replies = after.lines[0]?.pv ?? [];
  const answer = toSan(ply.fenAfter, replies, 1)[0];
  const playedLine = [ply.uci, ...replies];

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
        : `Gives up material, and it works. ${player} is ${standing(chance)}.`;
    case 'great': {
      const second = before.lines[1];
      const idea = describeIdea(ply.fenBefore, playedLine);
      const rest = second
        ? `Anything else leaves ${player} ${standing(chanceFor(ply.color, second.score))}.`
        : 'Nothing else works.';
      return idea ? `${idea} ${rest}` : `The only good move. ${rest}`;
    }
    case 'best':
    case 'excellent': {
      if (after.score.kind === 'mate' && after.score.value * winner > 0) {
        return `Mate in ${Math.abs(after.score.value)} from here.`;
      }
      const idea = describeIdea(ply.fenBefore, playedLine);
      return `${idea ? `${idea} ` : ''}${player} is ${standing(chance)}.`;
    }
    case 'tricky':
      return `${bestSan ?? 'Another move'} was a little better, but now only ${answer ?? 'one move'} is a good answer for ${opponent}, and it isn't the obvious one.`;
  }

  // The weaker moves: say what went wrong, then what was better and why.
  const reasons: string[] = [];
  const lost = -materialSwing(ply.fenBefore, playedLine, ply.color);
  const couldWin = best ? materialSwing(ply.fenBefore, best.pv, ply.color) : 0;
  if (after.score.kind === 'mate' && after.score.value * winner < 0) {
    reasons.push(`Allows mate in ${Math.abs(after.score.value)}, starting with ${answer}.`);
  } else if (best?.score.kind === 'mate' && best.score.value * winner > 0) {
    reasons.push(`Misses mate in ${Math.abs(best.score.value)}.`);
  } else if (lost > 0 && lost > -couldWin && answer) {
    const fork = findFork(ply.fenAfter, replies[0]!);
    reasons.push(
      fork.length
        ? `${answer} attacks the ${joinNames(fork)} at once, and ${player} loses ${nameMaterial(lost)}.`
        : `${player} loses ${nameMaterial(lost)} after ${answer}.`,
    );
  } else {
    reasons.push(`${player} is now ${standing(chance)}.`);
  }
  if (best && bestSan) {
    const idea = describeIdea(ply.fenBefore, best.pv);
    reasons.push(idea ? `Better: ${idea}` : `Best was ${bestSan}.`);
  }
  return reasons.join(' ');
}
