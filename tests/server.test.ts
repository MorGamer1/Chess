import { mkdtempSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';
import type { PositionEval } from '../src/analysis/types';
import { createApi } from '../server/api';

const PGN = '[White "Anna"]\n[Black "Ben"]\n[Result "1-0"]\n\n1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0';
const ENDED = Date.UTC(2026, 11, 5) / 1000;
const evaluation = (move: string): PositionEval => ({
  depth: 12,
  score: { kind: 'cp', value: 20 },
  lines: [{ score: { kind: 'cp', value: 20 }, pv: [move] }],
});
const EVALS: PositionEval[] = [
  ...['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'g7g6', 'h5f7'].map(evaluation),
  { depth: 0, lines: [], score: { kind: 'over', value: 1 } },
];

let asked: string[] = [];
let chesscom: Server;
let web: Server;
let address = '';
const databasePath = join(mkdtempSync(join(tmpdir(), 'chess-')), 'chess.db');

const listen = (server: Server) =>
  new Promise<string>(resolve =>
    server.listen(0, '127.0.0.1', () => resolve(`http://127.0.0.1:${(server.address() as AddressInfo).port}`)),
  );

let api: ReturnType<typeof createApi>;
async function start(source: string) {
  api = createApi({ players: 'Anna', databasePath, contact: 'test', chesscom: source });
  web = createServer((request, response) => void api.handle(request, response));
  address = await listen(web);
}
let source = '';

beforeAll(async () => {
  chesscom = createServer((request, response) => {
    asked.push(request.url!);
    response.setHeader('content-type', 'application/json');
    const isDecember = request.url!.endsWith('/games/2026/12');
    const player = { rating: 1000 };
    const game = {
      url: 'https://www.chess.com/game/live/1', uuid: 'g1', pgn: PGN, rules: 'chess', time_class: 'blitz',
      end_time: ENDED, white: { ...player, username: 'Anna' }, black: { ...player, username: 'Ben' },
    };
    response.end(JSON.stringify({ games: isDecember ? [game] : [] }));
  });
  source = await listen(chesscom);
  await start(source);
});
afterAll(() => {
  web.close();
  chesscom.close();
  api.close();
});

const put = (path: string, body: object, type = 'application/json') =>
  fetch(address + path, { method: 'PUT', headers: { 'content-type': type }, body: JSON.stringify(body) });
const GOOD = { depth: 12, endedAt: ENDED * 1000, evals: EVALS };

it('saves nothing for other players', async () => {
  expect((await fetch(`${address}/api/games/ben`)).status).toBe(404);
  expect((await put('/api/games/ben/ben-g1', GOOD)).status).toBe(404);
  expect(asked).toEqual([]);
});

it('refuses made-up games and analyses', async () => {
  expect((await put('/api/games/anna/anna-g2', GOOD)).status).toBe(404);
  expect((await put('/api/games/anna/anna-g1', { ...GOOD, evals: EVALS.slice(1) })).status).toBe(400);
  const illegal = [evaluation('e2e5'), ...EVALS.slice(1)];
  expect((await put('/api/games/anna/anna-g1', { ...GOOD, evals: illegal })).status).toBe(400);
  expect((await put('/api/games/anna/anna-g1', { ...GOOD, depth: 99 })).status).toBe(400);
  expect((await put('/api/games/anna/anna-g1', GOOD, 'text/plain')).status).toBe(415);
  expect(await (await fetch(`${address}/api/games/anna`)).json()).toEqual([]);
});

it('saves a real game, keeps the deeper analysis, and survives a restart', async () => {
  expect((await put('/api/games/anna/anna-g1', { ...GOOD, depth: 15 })).status).toBe(204);
  expect((await put('/api/games/anna/anna-g1', GOOD)).status).toBe(204); // not as deep
  web.close();
  api.close();
  await start(source);
  expect(await (await fetch(`${address}/api/games/anna`)).json()).toEqual([{ id: 'anna-g1', depth: 15 }]);
  const saved = await (await fetch(`${address}/api/games/anna/anna-g1`)).json();
  expect(saved.game.pgn).toBe(PGN);
  expect(saved.evals).toEqual(EVALS);
});

it('passes on only the requests to Chess.com that the app makes', async () => {
  expect((await fetch(`${address}/chesscom/player/ben/games/2026/12`)).status).toBe(200);
  expect(asked.at(-1)).toBe('/pub/player/ben/games/2026/12');
  expect((await fetch(`${address}/chesscom/player/ben`)).status).toBe(404);
  expect((await fetch(`${address}/chesscom/player/ben/games/archives`, { method: 'POST' })).status).toBe(404);
});
