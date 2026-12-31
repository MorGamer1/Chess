import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { extname, join } from 'node:path';
import { gzipSync } from 'node:zlib';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.wasm': 'application/wasm',
  '.svg': 'image/svg+xml',
  '.jpg': 'image/jpeg',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/plain; charset=utf-8',
};
const ZIPPED = new Set(['.html', '.js', '.css', '.json', '.wasm', '.svg', '.txt', '.md']);

type File = { body: Buffer; zipped?: Buffer; tag: string };

/** Serves the built page. Only files that exist at the start can be asked for. */
export function createFiles(folder: string) {
  const names = new Set(
    readdirSync(folder, { recursive: true, withFileTypes: true })
      .filter(entry => entry.isFile())
      .map(entry => join(entry.parentPath, entry.name).slice(folder.length).replaceAll('\\', '/')),
  );
  const files = new Map<string, File>();

  function read(name: string): File {
    let file = files.get(name);
    if (!file) {
      const body = readFileSync(folder + name);
      const tag = `"${createHash('sha1').update(body).digest('base64url')}"`;
      file = { body, tag, zipped: ZIPPED.has(extname(name)) ? gzipSync(body) : undefined };
      files.set(name, file);
    }
    return file;
  }

  return (request: IncomingMessage, response: ServerResponse) => {
    const headers = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin' };
    const path = (request.url ?? '/').split('?')[0]!;
    const name = path === '/' ? '/index.html' : path;
    if ((request.method !== 'GET' && request.method !== 'HEAD') || !names.has(name)) {
      response.writeHead(404, { ...headers, 'Content-Type': 'text/plain' }).end('Not found');
      return;
    }
    const { body, zipped, tag } = read(name);
    const caching = {
      ETag: tag,
      Vary: 'Accept-Encoding',
      // Names in /assets change with their content. The rest is checked each time.
      'Cache-Control': name.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
    };
    if (request.headers['if-none-match'] === tag) {
      response.writeHead(304, { ...headers, ...caching }).end();
      return;
    }
    const isZipped = zipped !== undefined && /\bgzip\b/.test(String(request.headers['accept-encoding']));
    const content = isZipped ? zipped : body;
    response.writeHead(200, {
      ...headers,
      ...caching,
      'Content-Type': TYPES[extname(name)] ?? 'application/octet-stream',
      'Content-Length': content.length,
      ...(isZipped && { 'Content-Encoding': 'gzip' }),
    });
    response.end(request.method === 'HEAD' ? undefined : content);
  };
}
