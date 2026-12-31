import { useSyncExternalStore } from 'react';
import { buildReview } from '../analysis/review';
import type { PositionEval, Review } from '../analysis/types';
import { parseGame } from '../chess/game';
import { loadOpenings } from '../chess/openings';
import { db } from './db';
import type { SavedGame } from './savedGame';

/*
 * The server can keep the analyses of the players named in its settings. This
 * file keeps the browser and the server equal: what one of them misses is
 * copied from the other, and the deeper analysis wins. For everyone else the
 * server answers "404" and their games stay in the browser.
 */
export type SyncState = {
  /** The player this is about, or '' before the first answer. */
  player: string;
  isSaved: boolean;
  isBusy: boolean;
  /** Analyses on the server. */
  count: number;
  /** Goes up when games arrived from the server, so pages can load them. */
  received: number;
  error: string;
};

/** The analyses on the server: each game's id and its depth. */
let onServer = new Map<string, number>();

let state: SyncState = { player: '', isSaved: false, isBusy: false, count: 0, received: 0, error: '' };
const listeners = new Set<() => void>();
function update(changes: Partial<SyncState>) {
  state = { ...state, ...changes };
  listeners.forEach(listener => listener());
}

export function useSync() {
  return useSyncExternalStore(
    listener => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state,
  );
}

const address = (player: string, id = '') => `/api/games/${player}${id && `/${encodeURIComponent(id)}`}`;

async function send(game: SavedGame, review: Review) {
  const response = await fetch(address(game.owner, game.id), {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ endedAt: game.endedAt, depth: review.depth, evals: review.evals }),
  });
  if (!response.ok) throw new Error(`The server didn't save a game (code ${response.status}).`);
}

async function receive(player: string, id: string) {
  const response = await fetch(address(player, id));
  if (!response.ok) throw new Error(`The server didn't send a game (code ${response.status}).`);
  const { game, depth, evals } = (await response.json()) as { game: SavedGame; depth: number; evals: PositionEval[] };
  // The labels are made here, so they always follow the newest rules.
  const review = buildReview(parseGame(game.pgn), evals, await loadOpenings(), depth);
  await db.saveGames([game]);
  await db.saveReview(id, review);
}

let running: Promise<void> = Promise.resolve();

/** Makes the browser and the server equal for one player. */
export function syncPlayer(name: string): Promise<void> {
  const player = name.toLowerCase();
  running = running.then(() => sync(player));
  return running;
}

async function sync(player: string) {
  if (!player) return;
  try {
    const response = await fetch(address(player));
    if (response.status === 404) return update({ player, isSaved: false, isBusy: false, count: 0, error: '' });
    if (!response.ok) throw new Error(`The server's database didn't answer (code ${response.status}).`);
    onServer = new Map(((await response.json()) as { id: string; depth: number }[]).map(item => [item.id, item.depth]));
    update({ player, isSaved: true, isBusy: true, count: onServer.size, error: '' });

    const reviewed = await db.reviewedIds();
    const games = (await db.gamesOf(player)).filter(game => reviewed.has(game.id));
    const local = new Map<string, number>();
    let problem = '';
    for (const game of games) {
      const review = (await db.review(game.id))!;
      local.set(game.id, review.depth);
      const depth = onServer.get(game.id);
      if (depth !== undefined && depth >= review.depth) continue;
      try {
        await send(game, review);
        onServer.set(game.id, review.depth);
        update({ count: onServer.size });
      } catch (failure) {
        problem = (failure as Error).message; // one bad game must not stop the rest
      }
    }

    let received = 0;
    for (const [id, depth] of onServer) {
      if ((local.get(id) ?? 0) >= depth) continue;
      await receive(player, id);
      if (++received % 10 === 0) update({ received: state.received + 1 });
    }
    update({ isBusy: false, error: problem, received: state.received + (received > 0 ? 1 : 0) });
  } catch (failure) {
    update({ player, isBusy: false, error: (failure as Error).message });
  }
}

/** Sends one new analysis, if the server saves this player's games. */
export async function saveOnServer(id: string, review: Review) {
  const game = await db.game(id);
  if (!game || !state.isSaved || game.owner !== state.player) return;
  try {
    await send(game, review);
    onServer.set(id, Math.max(review.depth, onServer.get(id) ?? 0));
    update({ count: onServer.size, error: '' });
  } catch (failure) {
    // The next visit sends it again, because the server still misses it.
    update({ error: (failure as Error).message });
  }
}
