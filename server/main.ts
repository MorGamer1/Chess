import { createServer } from 'node:http';
import { createApi } from './api';
import { createFiles } from './files';
import { apiOptions } from './options';

const options = apiOptions();
const api = createApi(options);
const files = createFiles(process.env.WEB_FOLDER ?? 'dist');

const server = createServer((request, response) => {
  void api.handle(request, response).then(isDone => {
    if (!isDone) files(request, response);
  });
});

const port = Number(process.env.PORT ?? 8080);
server.listen(port, () => {
  console.log(`Chess Review is ready on port ${port}. Saving games of: ${options.players || 'nobody'}`);
});

for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.on(signal, () => {
    server.close(() => {
      api.close();
      process.exit(0);
    });
    server.closeAllConnections();
  });
}
