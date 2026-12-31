import { db, type SavedGame } from './db';

/*
 * The browser asks our own server for /chesscom/..., and the server passes it
 * on to https://api.chess.com/pub/... with a proper User-Agent (see nginx.conf
 * and vite.config.ts). That API only lists finished games.
 */
const BASE = '/chesscom';

type ApiPlayer = { username: string; rating?: number };
type ApiGame = {
  url: string;
  uuid?: string;
  pgn?: string;
  rules: string;
  time_class: string;
  end_time: number;
  white: ApiPlayer;
  black: ApiPlayer;
};

export const isUsername = (name: string) => /^[\w-]{2,30}$/.test(name);

// Chess.com asks for one request at a time, so each one waits for the last.
let queue: Promise<unknown> = Promise.resolve();
function inTurn<T>(task: () => Promise<T>): Promise<T> {
  const result = queue.then(task);
  queue = result.catch(() => {});
  return result;
}

async function getJson<T>(path: string): Promise<T> {
  let response: Response;
  try {
    response = await fetch(BASE + path);
  } catch {
    throw new Error("The server can't be reached. Check your connection and try again.");
  }
  if (response.status === 404) throw new Error('Chess.com has no player with that username.');
  if (response.status === 429) throw new Error('Chess.com is limiting requests. Wait a minute and try again.');
  const isJson = response.headers.get('content-type')?.includes('json');
  if (!response.ok || !isJson) {
    throw new Error(`Chess.com didn't answer as expected (code ${response.status}). Try again later.`);
  }
  return response.json();
}

/** Months with games, newest first, as "2026/12". */
export async function listMonths(username: string): Promise<string[]> {
  const { archives } = await inTurn(() =>
    getJson<{ archives: string[] }>(`/player/${username.toLowerCase()}/games/archives`),
  );
  return archives
    .map(url => url.match(/(\d{4}\/\d{2})$/)?.[1])
    .filter(month => month !== undefined)
    .reverse();
}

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

/** Downloads one month into the browser's storage, unless it is already there. */
export async function downloadMonth(username: string, month: string): Promise<void> {
  const owner = username.toLowerCase();
  const key = `${owner}/${month}`;
  const downloadedAt = await db.monthDownloadedAt(key);
  const [year, number] = month.split('/').map(Number);
  // A day of margin, because Chess.com's months may end in another time zone.
  const monthIsOver = Date.UTC(year!, number!, 2);
  if (downloadedAt && downloadedAt > monthIsOver) return;

  const { games } = await inTurn(() => getJson<{ games: ApiGame[] }>(`/player/${owner}/games/${month}`));
  await db.saveGames(games.map(game => toSavedGame(owner, game)).filter(game => game !== null));
  await db.setMonthDownloaded(key);
}
