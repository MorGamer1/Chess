import type { IncomingMessage, ServerResponse } from 'node:http';
import { gzipSync } from 'node:zlib';
import { DEPTHS } from '../src/data/depths';
import { toSavedGame, type ApiGame, type SavedGame } from '../src/data/savedGame';
import { checkEvals } from './checkEvals';
import { openStore, type Store } from './store';

export type ApiOptions = {
  /** Chess.com usernames whose analyses are saved, like "anna, ben". Nobody when empty. */
  players: string;
  databasePath: string;
  contact: string;
  /** Another address than Chess.com's, for tests. */
  chesscom?: string;
};

const BIGGEST_BODY = 4_000_000;
const MONTH = 24 * 60 * 60 * 1000 * 28;

class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

/** Answers /chesscom/... and /api/..., and returns false for any other address. */
export function createApi({ players, databasePath, contact, chesscom = 'https://api.chess.com' }: ApiOptions) {
  const savedPlayers = new Set(players.toLowerCase().split(/[\s,]+/).filter(Boolean));
  const store: Store | null = savedPlayers.size > 0 ? openStore(databasePath) : null;
  const headers = { 'User-Agent': `ChessReview/0.4 (${contact})` };

  /** Passes a request on to Chess.com. Only the two kinds the app makes are allowed. */
  async function passOn(request: IncomingMessage, response: ServerResponse, path: string) {
    const match = path.match(/^\/chesscom(\/player\/[\w-]+\/games\/(?:archives|\d{4}\/\d{2}))$/);
    if (!match || request.method !== 'GET') throw new HttpError(404, 'Not found');
    let answer: Response;
    let body: Buffer;
    try {
      answer = await fetch(`${chesscom}/pub${match[1]}`, { headers, signal: AbortSignal.timeout(30_000) });
      body = Buffer.from(await answer.arrayBuffer());
    } catch {
      throw new HttpError(502, "Chess.com can't be reached");
    }
    send(request, response, answer.status, body, answer.headers.get('content-type') ?? 'text/plain');
  }

  // Chess.com asks for one request at a time. The last few months stay in memory,
  // because games are often sent one after another from the same month.
  const months = new Map<string, { at: number; games: SavedGame[] }>();
  let queue: Promise<unknown> = Promise.resolve();
  function monthOf(player: string, month: string, id: string): Promise<SavedGame | undefined> {
    const key = `${player}/${month}`;
    const task = async () => {
      const known = months.get(key);
      const found = known?.games.find(game => game.id === id);
      if (found || (known && Date.now() - known.at < 60_000)) return found;
      const answer = await fetch(`${chesscom}/pub/player/${player}/games/${month}`, {
        headers,
        signal: AbortSignal.timeout(30_000),
      });
      if (answer.status === 404) return undefined;
      if (!answer.ok) throw new HttpError(502, `Chess.com answered with code ${answer.status}`);
      const { games } = (await answer.json()) as { games: ApiGame[] };
      const list = games.map(game => toSavedGame(player, game)).filter(game => game !== null);
      months.delete(key);
      months.set(key, { at: Date.now(), games: list });
      if (months.size > 6) months.delete(months.keys().next().value!);
      return list.find(game => game.id === id);
    };
    const result = queue.then(task);
    queue = result.catch(() => {});
    return result;
  }

  /** The game as Chess.com has it, so that nobody can save a made-up one. */
  async function realGame(player: string, id: string, endedAt: number) {
    const name = (time: number) => new Date(time).toISOString().slice(0, 7).replace('-', '/');
    const day = 24 * 60 * 60 * 1000;
    // Around midnight on the last day, Chess.com may count it as another month.
    for (const month of new Set([name(endedAt), name(endedAt - day), name(endedAt + day)])) {
      const game = await monthOf(player, month, id);
      if (game) return game;
    }
    throw new HttpError(404, "Chess.com doesn't have this game");
  }

  async function saved(request: IncomingMessage, response: ServerResponse, path: string) {
    const [, player, id] = path.match(/^\/api\/games\/([\w-]+)(?:\/([\w-]+))?$/) ?? [];
    if (!player) throw new HttpError(404, 'Not found');
    if (!store || !savedPlayers.has(player)) throw new HttpError(404, "This server doesn't save games of this player");

    if (request.method === 'GET' && !id) return sendJson(request, response, store.list(player));
    if (request.method === 'GET' && id) {
      const analysis = store.get(player, id);
      if (!analysis) throw new HttpError(404, "This game isn't saved here");
      return sendJson(request, response, analysis);
    }
    if (request.method === 'PUT' && id) {
      // Asking for JSON keeps other websites from sending things through your browser.
      if (!request.headers['content-type']?.startsWith('application/json')) throw new HttpError(415, 'Send JSON');
      const { depth, endedAt, evals } = await readJson(request);
      if (!DEPTHS.some(item => item.value === depth)) throw new HttpError(400, 'Unknown depth');
      if (typeof endedAt !== 'number' || endedAt < Date.UTC(2005, 0) || endedAt > Date.now() + MONTH) {
        throw new HttpError(400, 'Unknown date');
      }
      const game = store.get(player, id)?.game ?? (await realGame(player, id, endedAt));
      let checked;
      try {
        checked = checkEvals(game.pgn, evals);
      } catch (problem) {
        throw new HttpError(400, (problem as Error).message);
      }
      store.save({ game, depth: depth as number, evals: checked });
      response.writeHead(204).end();
      return;
    }
    throw new HttpError(405, 'Not allowed');
  }

  async function handle(request: IncomingMessage, response: ServerResponse): Promise<boolean> {
    const path = (request.url ?? '/').split('?')[0]!;
    const isApi = path.startsWith('/api/');
    if (!isApi && !path.startsWith('/chesscom/')) return false;
    try {
      await (isApi ? saved : passOn)(request, response, path);
    } catch (problem) {
      const status = problem instanceof HttpError ? problem.status : 500;
      if (status === 500) console.error(problem);
      if (response.headersSent) response.destroy();
      else sendJson(request, response, { error: status === 500 ? 'Something went wrong' : (problem as Error).message }, status);
    }
    return true;
  }

  return { handle, close: () => store?.close() };
}

async function readJson(request: IncomingMessage): Promise<Record<string, unknown>> {
  const parts: Buffer[] = [];
  let size = 0;
  for await (const part of request) {
    size += part.length;
    if (size > BIGGEST_BODY) throw new HttpError(413, 'Too big');
    parts.push(part);
  }
  try {
    const value = JSON.parse(Buffer.concat(parts).toString());
    if (value && typeof value === 'object') return value;
  } catch {
    // Falls through to the error below.
  }
  throw new HttpError(400, 'This is not JSON');
}

function sendJson(request: IncomingMessage, response: ServerResponse, value: unknown, status = 200) {
  send(request, response, status, Buffer.from(JSON.stringify(value)), 'application/json');
}

function send(request: IncomingMessage, response: ServerResponse, status: number, body: Buffer, type: string) {
  const isZipped = body.length > 1000 && /\bgzip\b/.test(String(request.headers['accept-encoding']));
  const content = isZipped ? gzipSync(body) : body;
  response.writeHead(status, {
    'Content-Type': type,
    'Content-Length': content.length,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...(isZipped && { 'Content-Encoding': 'gzip' }),
  });
  response.end(content);
}
