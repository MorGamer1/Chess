import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// In development Vite plays the part nginx has in Docker: it passes
// /chesscom/... on to the public Chess.com API.
const chesscom = {
  '/chesscom': {
    target: process.env.CHESSCOM_API ?? 'https://api.chess.com',
    changeOrigin: true,
    headers: { 'User-Agent': 'ChessReview/0.3 (self-hosted)' },
    rewrite: (path: string) => path.replace(/^\/chesscom/, '/pub'),
  },
};

export default defineConfig({
  plugins: [react()],
  server: { proxy: chesscom },
  preview: { proxy: chesscom },
  test: { testTimeout: 120_000 },
});
