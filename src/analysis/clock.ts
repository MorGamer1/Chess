import type { Color, Game } from './types';

/** Reads "180+2" as 180 seconds plus 2 per move. Daily games have no clock. */
function readTimeControl(game: Game) {
  const match = game.headers.TimeControl?.match(/^(\d+)(?:\+(\d+(?:\.\d+)?))?$/);
  return match ? { base: Number(match[1]), increment: Number(match[2] ?? 0) } : null;
}

/** Seconds spent on each move, or undefined where the PGN has no clock times. */
export function timeSpent(game: Game): (number | undefined)[] {
  const control = readTimeControl(game);
  if (!control) return game.plies.map(() => undefined);
  const left: Record<Color, number> = { w: control.base, b: control.base };
  return game.plies.map(ply => {
    if (ply.clock === undefined) return undefined;
    const spent = left[ply.color] + control.increment - ply.clock;
    left[ply.color] = ply.clock;
    return Math.max(0, Math.round(spent * 10) / 10);
  });
}

/** Share of the starting time left before each move, from 0 to 1. */
export function clockShare(game: Game): (number | undefined)[] {
  const control = readTimeControl(game);
  const left: Record<Color, number | undefined> = { w: control?.base, b: control?.base };
  return game.plies.map(ply => {
    const before = left[ply.color];
    left[ply.color] = ply.clock;
    return control && before !== undefined ? before / control.base : undefined;
  });
}

export function formatSeconds(seconds: number) {
  if (seconds < 10) return `${seconds.toFixed(1)}s`;
  const whole = Math.round(seconds);
  return whole < 60 ? `${whole}s` : `${Math.floor(whole / 60)}m ${whole % 60}s`;
}
