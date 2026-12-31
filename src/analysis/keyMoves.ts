import type { Color, Game, Label, ReviewedMove } from './types';

const KEY_LABELS = new Set<Label>(['brilliant', 'great', 'tricky', 'mistake', 'miss', 'blunder']);
export const isKeyMove = (label: Label) => KEY_LABELS.has(label);

/** Moves worth stopping at, as move indexes. Leave out the color for both. */
export function keyMovesOf(game: Game, moves: ReviewedMove[], color?: Color): number[] {
  return moves.flatMap((move, i) => (isKeyMove(move.label) && (!color || game.plies[i]!.color === color) ? [i] : []));
}
