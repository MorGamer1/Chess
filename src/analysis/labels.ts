import type { Label } from './types';

/** Everything the interface needs to know about each kind of move. */
export const LABELS: Record<Label, { name: string; symbol: string; about: string; nag?: number }> = {
  brilliant: { name: 'Brilliant', symbol: '!!', nag: 3, about: 'A sound sacrifice that is the best move, or very close to it.' },
  great: { name: 'Great', symbol: '!', nag: 1, about: 'The only move that keeps or changes the result of the game.' },
  best: { name: 'Best', symbol: '★', about: "The engine's first choice." },
  excellent: { name: 'Excellent', symbol: '✓✓', about: 'Almost as good as the best move.' },
  good: { name: 'Good', symbol: '✓', about: 'A solid move with something slightly better available.' },
  book: { name: 'Book', symbol: '≡', about: 'A known opening move.' },
  forced: { name: 'Forced', symbol: '→', about: 'The only legal move.' },
  tricky: { name: 'Tricky', symbol: '!?', nag: 5, about: 'Not the best move, but it sets a problem that is hard to solve.' },
  inaccuracy: { name: 'Inaccuracy', symbol: '?!', nag: 6, about: 'A weak move that gives away a little.' },
  mistake: { name: 'Mistake', symbol: '?', nag: 2, about: 'A bad move that clearly worsens the position.' },
  miss: { name: 'Miss', symbol: '✕', nag: 2, about: "A missed chance to punish the opponent's error." },
  blunder: { name: 'Blunder', symbol: '??', nag: 4, about: 'A very bad move that can lose the game.' },
};

export const LABEL_ORDER = Object.keys(LABELS) as Label[];
