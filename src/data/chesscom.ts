import { db } from './db';
import { toSavedGame, type ApiGame } from './savedGame';

/*
 * The browser asks our own server for /chesscom/..., and the server passes it
 * on to https://api.chess.com/pub/... with a proper User-Agent (see server/api.ts). That API only lists finished games.
 */
const BASE = '/chesscom';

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
