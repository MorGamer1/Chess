import type { ApiOptions } from './api';

/** The server's settings, from the container's environment. */
export function apiOptions(): ApiOptions {
  return {
    players: process.env.SAVE_GAMES_OF ?? '',
    databasePath: process.env.DATABASE ?? 'data/chess.db',
    contact: (process.env.CONTACT || 'self-hosted').replace(/[^\x20-\x7e]/g, ''),
    chesscom: process.env.CHESSCOM_API,
  };
}
