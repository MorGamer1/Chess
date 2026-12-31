import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { Review } from '../analysis/types';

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

export type Attempt = { solved: boolean; at: number; set: string };

export const PASTED = '@pasted';

interface Schema extends DBSchema {
  games: { key: string; value: SavedGame; indexes: { owner: string } };
  reviews: { key: string; value: Review };
  months: { key: string; value: number }; // "name/2026/12" to when it was downloaded
  attempts: { key: string; value: Attempt }; // puzzle id to the last try
}

// Everything is kept in the browser (IndexedDB), so there is no server database.
let connection: Promise<IDBPDatabase<Schema>> | undefined;
function open() {
  connection ??= openDB<Schema>('chess-review', 2, {
    upgrade(db, oldVersion) {
      if (oldVersion < 1) {
        db.createObjectStore('games', { keyPath: 'id' }).createIndex('owner', 'owner');
        db.createObjectStore('reviews');
        db.createObjectStore('months');
      }
      if (oldVersion < 2) db.createObjectStore('attempts');
    },
    // Another tab with an older version open must not block the upgrade.
    blocking: (_old, _new, event) => (event.target as IDBDatabase).close(),
  });
  return connection;
}

export const db = {
  game: async (id: string) => (await open()).get('games', id),
  gamesOf: async (owner: string) => {
    const games = await (await open()).getAllFromIndex('games', 'owner', owner);
    return games.sort((a, b) => b.endedAt - a.endedAt);
  },
  saveGames: async (games: SavedGame[]) => {
    const transaction = (await open()).transaction('games', 'readwrite');
    await Promise.all([...games.map(game => transaction.store.put(game)), transaction.done]);
  },
  deleteGame: async (id: string) => {
    await (await open()).delete('games', id);
    await (await open()).delete('reviews', id);
  },
  review: async (id: string) => (await open()).get('reviews', id),
  saveReview: async (id: string, review: Review) => {
    await (await open()).put('reviews', review, id);
  },
  reviewedIds: async () => new Set(await (await open()).getAllKeys('reviews')),
  attempts: async () => {
    const store = (await open()).transaction('attempts').store;
    const [keys, values] = await Promise.all([store.getAllKeys(), store.getAll()]);
    return new Map(keys.map((key, i) => [key, values[i]!]));
  },
  saveAttempt: async (id: string, attempt: Attempt) => {
    await (await open()).put('attempts', attempt, id);
  },
  monthDownloadedAt: async (key: string) => (await open()).get('months', key),
  setMonthDownloaded: async (key: string) => {
    await (await open()).put('months', Date.now(), key);
  },
};
