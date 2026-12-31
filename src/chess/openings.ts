import type { Ply } from '../analysis/types';

/** Position (without move counters) to "ECO|Name", or '' on the way to one. */
export type OpeningBook = Record<string, string>;

export async function loadOpenings(): Promise<OpeningBook> {
  const response = await fetch(`${import.meta.env.BASE_URL}openings.json`);
  if (!response.ok) throw new Error('The opening names could not be loaded.');
  return response.json();
}

/** How many moves from the start are known theory, and the opening's name. */
export function findOpening(plies: Ply[], book: OpeningBook) {
  let bookMoves = 0;
  let name: string | null = null;
  for (const ply of plies) {
    const entry = book[ply.fenAfter.split(' ').slice(0, 4).join(' ')];
    if (entry === undefined) break;
    bookMoves++;
    if (entry) name = entry.split('|')[1] ?? null;
  }
  return { bookMoves, name };
}
