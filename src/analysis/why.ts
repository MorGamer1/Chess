import { Chess, type Square } from 'chess.js';
import { findFork, materialSwing, nameMaterial, passMove } from '../chess/tactics';
import { purposesOf } from '../chess/purpose';
import { describeIdea, joinNames, standing, toSan } from './explain';
import { chanceFor } from './score';
import type { Color, EngineLine, PositionEval, Score } from './types';

const NAMES = { w: 'White', b: 'Black' };
const turnOf = (fen: string) => fen.split(' ')[1] as Color;

/** The position after some moves of a line. */
export function fenAfter(fen: string, moves: string[]) {
  const chess = new Chess(fen);
  for (const move of moves) chess.move(move);
  return chess.fen();
}

/** The reasons for a good move: what it does, what it prepares and what it stops. */
export function whyGood(fen: string, line: string[], score?: Score, stoppedThreat = ''): string[] {
  const san = toSan(fen, line, 1)[0];
  if (!san) return [];
  // A puzzle ends when something is won, so its last capture isn't answered.
  const isPuzzle = !score && !toSan(fen, line, line.length).at(-1)!.endsWith('#');
  const ideaFrom = (step: number) =>
    describeIdea(fenAfter(fen, line.slice(0, step)), [...line.slice(step), ...(isPuzzle ? ['none'] : [])]);
  const idea = ideaFrom(0);
  const reasons = idea ? [idea] : [];
  for (const { text, targets } of purposesOf(fen, line[0]!)) {
    if (targets.length && idea.includes(' at once')) continue; // said already
    const sentence = `${san} ${text}.`;
    if (sentence !== idea) reasons.push(reasons.length ? `It also ${text}.` : sentence);
  }

  // The point often comes a move or two later.
  for (const step of [2, 4]) {
    if (line.length <= step) break;
    if (line[step]!.slice(2, 4) === line[step - 1]!.slice(2, 4)) continue; // taking back wins nothing
    const next = ideaFrom(step);
    if (/checkmate|forces mate|wins|at once|promotes|attacks/.test(next)) {
      reasons.push(`After ${toSan(fen, line.slice(0, step), step).slice(1).join(' ')}, ${next}`);
      break;
    }
  }
  if (stoppedThreat) reasons.push(`${reasons.length ? 'It also' : san} stops a threat: ${stoppedThreat}`);
  if (reasons.length === 0) {
    const color = turnOf(fen);
    const result = score ? `, and ${NAMES[color]} is ${standing(chanceFor(color, score))}` : '';
    reasons.push(`${san} is a quiet move. Nothing is won right away${result}. Play the line to see what follows.`);
  }
  return reasons;
}

/** What goes wrong after a weak move, from the engine's view of the position after it. */
export function whyBad(fen: string, uci: string, after: PositionEval, before?: Score): string {
  const color = turnOf(fen);
  const player = NAMES[color];
  const reply = after.lines[0]?.pv ?? [];
  const next = fenAfter(fen, [uci]);
  const answer = toSan(next, reply, 1)[0];
  const { score } = after;
  const result = standing(chanceFor(color, score));
  const earlier = before ? standing(chanceFor(color, before)) : result;
  const now =
    earlier === result ? `${player} is ${result} after that.` : `That takes ${player} from ${earlier} to ${result}.`;
  if (score.kind === 'over') return score.value === 0 ? 'The game ends in a draw after that.' : now;
  if (score.kind === 'mate' && score.value > 0 !== (color === 'w')) {
    return `It allows mate in ${Math.abs(score.value)}, starting with ${answer}.`;
  }
  const lost = -materialSwing(fen, [uci, ...reply], color);
  if (!answer) return now;
  if (lost > 0) {
    const fork = findFork(next, reply[0]!);
    return fork.length
      ? `${answer} attacks the ${joinNames(fork)} at once, and ${player} loses ${nameMaterial(lost)}.`
      : `${player} loses ${nameMaterial(lost)} after ${answer}.`;
  }
  const isTakenBack = new Chess(fen).get(uci.slice(2, 4) as Square) && reply[0]!.slice(2, 4) === uci.slice(2, 4);
  const idea = isTakenBack ? `${answer} takes back.` : describeIdea(next, reply);
  return `${idea || `${NAMES[turnOf(next)]} answers ${answer}.`} ${now}`;
}

/** What a player would do with an extra move. Empty when that wins nothing. */
export function describeThreat(passedFen: string, line: EngineLine): string {
  const color = turnOf(passedFen);
  const san = toSan(passedFen, line.pv, 1)[0];
  if (!san) return '';
  if (line.score.kind === 'mate' && line.score.value > 0 === (color === 'w')) {
    const moves = Math.abs(line.score.value);
    return `${NAMES[color]} threatens ${moves === 1 ? `${san}, checkmate` : `mate in ${moves}, starting with ${san}`}.`;
  }
  const gain = materialSwing(passedFen, line.pv, color);
  return gain > 0 ? `${NAMES[color]} threatens ${san}, which wins ${nameMaterial(gain)}.` : '';
}

/** True when the threat can't be carried out, or wins nothing, after the best line's first move. */
export function isStopped(fen: string, line: string[], threat: string[]): boolean {
  const uci = threat[0]!;
  const passed = passMove(fen);
  if (!passed) return false;
  const color = turnOf(passed);
  if (materialSwing(fen, line, color) > 0) return false; // something is lost anyway
  const chess = new Chess(fenAfter(fen, line.slice(0, 1)));
  if (!chess.moves({ verbose: true }).some(move => move.lan === uci)) return true;
  const next = chess.fen();
  const move = chess.move(uci);
  if (new Chess(fenAfter(passed, [uci])).isCheckmate()) return !chess.isCheckmate();
  if (!move.captured) return new Chess(passed).get(move.to) !== undefined; // the target has moved away
  // The cheapest way to take back decides whether the capture still pays.
  const answers = chess.moves({ verbose: true }).filter(answer => answer.to === move.to);
  return answers.some(answer => materialSwing(next, [uci, answer.lan, 'none'], color) <= 0);
}
