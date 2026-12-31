import { toSan } from './explain';
import { LABELS } from './labels';
import type { Game, Review, Score } from './types';

function evalTag(score: Score) {
  if (score.kind === 'over') return '';
  if (score.kind === 'mate') return `[%eval #${score.value}] `;
  return `[%eval ${(score.value / 100).toFixed(2)}] `;
}

function clockTag(seconds: number | undefined) {
  if (seconds === undefined) return '';
  const minutes = Math.floor(seconds / 60) % 60;
  const rest = Math.round((seconds % 60) * 10) / 10;
  const pad = (value: number) => (value < 10 ? `0${value}` : String(value));
  return `[%clk ${Math.floor(seconds / 3600)}:${pad(minutes)}:${pad(rest)}] `;
}

const WITH_BETTER_LINE = new Set(['tricky', 'inaccuracy', 'mistake', 'miss', 'blunder']);

/** The game as PGN with evaluations, labels and the engine's better lines. */
export function exportPgn(game: Game, review: Review): string {
  const headers = { ...game.headers, Annotator: 'Chess Review with Stockfish 19' };
  const tags = Object.entries(headers)
    .map(([key, value]) => `[${key} "${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"]`)
    .join('\n');

  const body: string[] = [];
  game.plies.forEach((ply, i) => {
    const move = review.moves[i]!;
    const { nag, name } = LABELS[move.label];
    const number = `${ply.moveNumber}${ply.color === 'w' ? '.' : '...'}`;
    const note = `${evalTag(review.evals[i + 1]!.score)}${clockTag(ply.clock)}${name}. ${move.note}`;
    body.push(`${number} ${ply.san}${nag ? ` $${nag}` : ''} {${note}}`);

    if (WITH_BETTER_LINE.has(move.label)) {
      const best = toSan(ply.fenBefore, review.evals[i]!.lines[0]?.pv ?? [], 6);
      if (best.length) body.push(`(${numberMoves(best, ply.moveNumber, ply.color === 'w')})`);
    }
  });
  return `${tags}\n\n${body.join('\n')}\n${game.headers.Result ?? '*'}\n`;
}

/** ["Nf3", "Nc6"] becomes "2. Nf3 Nc6". */
export function numberMoves(moves: string[], start: number, whiteFirst: boolean): string {
  let number = start;
  let white = whiteFirst;
  return moves
    .map((san, i) => {
      const prefix = white ? `${number}. ` : i === 0 ? `${number}... ` : '';
      if (!white) number++;
      white = !white;
      return prefix + san;
    })
    .join(' ');
}
