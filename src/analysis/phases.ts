import type { Color, Game, ReviewedMove } from './types';

export const PHASES = ['opening', 'middlegame', 'endgame'] as const;
export type Phase = (typeof PHASES)[number];

/**
 * The phase of each move. The middlegame starts when four pieces have been
 * traded or a back rank has emptied, the endgame when six or fewer pieces are
 * left (not counting kings and pawns). Lichess splits games in a similar way.
 */
export function phasesOf(game: Game): Phase[] {
  let phase: Phase = 'opening';
  return game.plies.map(ply => {
    const board = ply.fenBefore.split(' ')[0]!;
    const ranks = board.split('/');
    const pieces = board.replace(/[^nbrq]/gi, '').length;
    const isEmptied = ranks[0]!.replace(/[^a-z]/g, '').length < 4 || ranks[7]!.replace(/[^A-Z]/g, '').length < 4;
    if (pieces <= 6) phase = 'endgame';
    else if (phase === 'opening' && (pieces <= 10 || isEmptied)) phase = 'middlegame';
    return phase;
  });
}

export const STAGES = ['Opening', 'Early middlegame', 'Late middlegame', 'Endgame'] as const;
export type Stage = (typeof STAGES)[number];

/** Like the phases, with the middlegame split when ten or fewer pieces are left. */
export function stagesOf(game: Game): Stage[] {
  return phasesOf(game).map((phase, i) => {
    if (phase === 'opening') return 'Opening';
    if (phase === 'endgame') return 'Endgame';
    const pieces = game.plies[i]!.fenBefore.split(' ')[0]!.replace(/[^nbrq]/gi, '').length;
    return pieces > 10 ? 'Early middlegame' : 'Late middlegame';
  });
}

export function average(values: number[]): number | null {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
}

/** Average move accuracy of a player in each phase, null when it had no moves. */
export function phaseAccuracy(game: Game, moves: ReviewedMove[], color: Color): Record<Phase, number | null> {
  const phases = phasesOf(game);
  const of = (phase: Phase) =>
    average(moves.flatMap((move, i) => (phases[i] === phase && game.plies[i]!.color === color ? [move.accuracy] : [])));
  return { opening: of('opening'), middlegame: of('middlegame'), endgame: of('endgame') };
}
