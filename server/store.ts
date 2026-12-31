import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { gunzipSync, gzipSync } from 'node:zlib';
import type { PositionEval } from '../src/analysis/types';
import type { SavedGame } from '../src/data/savedGame';

export type Analysis = { game: SavedGame; depth: number; evals: PositionEval[] };

/** The database: one SQLite file with one row for each analysed game. */
export function openStore(path: string) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const database = new DatabaseSync(path);
  database.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS analyses (
      id TEXT PRIMARY KEY,
      player TEXT NOT NULL,
      ended_at INTEGER NOT NULL,
      saved_at INTEGER NOT NULL,
      depth INTEGER NOT NULL,
      game TEXT NOT NULL,   -- JSON
      evals BLOB NOT NULL   -- JSON, compressed with gzip
    );
    CREATE INDEX IF NOT EXISTS analyses_player ON analyses (player, ended_at);
  `);

  const list = database.prepare('SELECT id, depth FROM analyses WHERE player = ? ORDER BY ended_at DESC');
  const get = database.prepare('SELECT game, depth, evals FROM analyses WHERE player = ? AND id = ?');
  // A saved analysis is only replaced by a deeper one.
  const save = database.prepare(`
    INSERT INTO analyses (id, player, ended_at, saved_at, depth, game, evals) VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (id) DO UPDATE SET saved_at = excluded.saved_at, depth = excluded.depth, evals = excluded.evals
    WHERE excluded.depth > analyses.depth
  `);

  return {
    list: (player: string) => list.all(player) as { id: string; depth: number }[],
    get(player: string, id: string): Analysis | null {
      const row = get.get(player, id) as { game: string; depth: number; evals: Uint8Array } | undefined;
      if (!row) return null;
      return { game: JSON.parse(row.game), depth: row.depth, evals: JSON.parse(gunzipSync(row.evals).toString()) };
    },
    save({ game, depth, evals }: Analysis) {
      const packed = gzipSync(JSON.stringify(evals));
      save.run(game.id, game.owner, game.endedAt, Date.now(), depth, JSON.stringify(game), packed);
    },
    close: () => database.close(),
  };
}

export type Store = ReturnType<typeof openStore>;
