// Rebuilds public/puzzles from the free puzzle collection of Lichess (CC0).
// It reads the collection from standard input (a 300 MB download, needs zstd):
// curl https://database.lichess.org/lichess_db_puzzle.csv.zst | zstdcat | node scripts/update-puzzles.mjs
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createInterface } from 'node:readline';
import { Chess } from 'chess.js';

const LOWEST = 500;
const HIGHEST = 2500;
/** How many puzzles to keep for each theme in every step of 100 rating points. */
const PER_STEP = 20;

const page = await readFile('src/data/puzzles.ts', 'utf8');
const themes = [...page.matchAll(/\{ id: '(\w+)', name:/g)].map(match => match[1]);
const kept = new Map(themes.map(theme => [theme, new Map()]));

for await (const line of createInterface({ input: process.stdin })) {
  const [id, fen, moves, ratingText, deviation, popularity, plays, themeText] = line.split(',');
  const rating = Number(ratingText);
  // Only puzzles many people played and liked, with a settled rating.
  if (!(rating >= LOWEST && rating < HIGHEST) || Number(deviation) > 90) continue;
  if (Number(popularity) < 90 || Number(plays) < 500) continue;

  const puzzle = { row: [id, fen, moves, rating, themeText], plays: Number(plays) };
  const step = Math.floor(rating / 100);
  for (const theme of themeText.split(' ')) {
    const steps = kept.get(theme);
    if (!steps) continue;
    const best = steps.get(step) ?? [];
    steps.set(step, best);
    if (best.length === PER_STEP && best.at(-1).plays >= puzzle.plays) continue;
    best.push(puzzle);
    best.sort((a, b) => b.plays - a.plays);
    best.length = Math.min(best.length, PER_STEP);
  }
}

await mkdir('public/puzzles', { recursive: true });
for (const [theme, steps] of kept) {
  const rows = [...steps.values()].flat().map(({ row }) => row).sort((a, b) => a[3] - b[3]);
  if (rows.length < 50) throw new Error(`Only ${rows.length} puzzles for ${theme}`);
  for (const [, fen, moves] of rows) {
    const chess = new Chess(fen);
    for (const move of moves.split(' ')) chess.move(move); // throws when a move is illegal
  }
  await writeFile(`public/puzzles/${theme}.json`, `[\n${rows.map(row => JSON.stringify(row)).join(',\n')}\n]\n`);
  console.log(theme, rows.length, `${rows[0][3]} to ${rows.at(-1)[3]}`);
}
