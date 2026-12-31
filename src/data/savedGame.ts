export type Side = { name: string; rating?: number };

export type SavedGame = {
  id: string;
  /** Lower-case Chess.com username, or PASTED for games added by hand. */
  owner: string;
  pgn: string;
  white: Side;
  black: Side;
  result: string; // "1-0", "0-1" or "1/2-1/2"
  endedAt: number; // milliseconds
  timeClass: string; // bullet, blitz, rapid, daily
  url?: string;
};

type ApiPlayer = { username: string; rating?: number };
export type ApiGame = {
  url: string;
  uuid?: string;
  pgn?: string;
  rules: string;
  time_class: string;
  end_time: number;
  white: ApiPlayer;
  black: ApiPlayer;
};

/** Turns a game from Chess.com's API into what we keep, or null for games we can't review. */
export function toSavedGame(owner: string, game: ApiGame): SavedGame | null {
  if (game.rules !== 'chess' || !game.pgn) return null; // variants need another engine
  const result = game.pgn.match(/\[Result "([^"]+)"\]/)?.[1] ?? '*';
  if (result === '*') return null;
  return {
    id: `${owner}-${game.uuid ?? game.url.split('/').pop()}`,
    owner,
    pgn: game.pgn,
    white: { name: game.white.username, rating: game.white.rating },
    black: { name: game.black.username, rating: game.black.rating },
    result,
    endedAt: game.end_time * 1000,
    timeClass: game.time_class,
    url: game.url,
  };
}
