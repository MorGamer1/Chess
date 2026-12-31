// Downloads the public-domain (CC0) opening names from Lichess and turns them
// into public/openings.json: { position: "ECO|Name" }. Positions on the way to
// a named opening are stored with an empty name, so they still count as book.
import { writeFileSync } from 'node:fs';
import { Chess } from 'chess.js';

const base = 'https://raw.githubusercontent.com/lichess-org/chess-openings/master/';
const book = {};
const key = fen => fen.split(' ').slice(0, 4).join(' ');

for (const letter of 'abcde') {
  const response = await fetch(`${base}${letter}.tsv`);
  if (!response.ok) throw new Error(`Could not download ${letter}.tsv: ${response.status}`);
  const rows = (await response.text()).trim().split('\n').slice(1);
  for (const row of rows) {
    const [eco, name, pgn] = row.split('\t');
    const chess = new Chess();
    for (const token of pgn.trim().split(/\s+/)) {
      if (/^\d+\./.test(token)) continue;
      chess.move(token);
      book[key(chess.fen())] ??= '';
    }
    book[key(chess.fen())] = `${eco}|${name}`;
  }
}
writeFileSync(new URL('../public/openings.json', import.meta.url), JSON.stringify(book));
console.log(`${Object.keys(book).length} positions`);
