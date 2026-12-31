import react from '@vitejs/plugin-react';
import type { PreviewServer, ViteDevServer } from 'vite';
import { defineConfig } from 'vitest/config';
import { createApi } from './server/api';
import { apiOptions } from './server/options';

/** Runs our own server inside Vite, so development works like the real thing. */
function api() {
  const connect = (server: ViteDevServer | PreviewServer) => {
    const { handle } = createApi(apiOptions());
    server.middlewares.use((request, response, next) => {
      void handle(request, response).then(isDone => isDone || next());
    });
  };
  return { name: 'chess-review-api', configureServer: connect, configurePreviewServer: connect };
}

export default defineConfig(({ isSsrBuild }) => ({
  plugins: [react(), api()],
  // "npm run build" also packs the server and what it needs into one file.
  ...(isSsrBuild && { ssr: { noExternal: true as const }, build: { copyPublicDir: false } }),
  test: { testTimeout: 120_000 },
}));
