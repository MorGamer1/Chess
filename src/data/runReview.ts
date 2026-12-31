import { useSyncExternalStore } from 'react';
import { buildReview, REVIEW_VERSION } from '../analysis/review';
import type { Game, PositionEval, Review } from '../analysis/types';
import { parseGame } from '../chess/game';
import { loadOpenings, type OpeningBook } from '../chess/openings';
import { analyzeGame } from '../engine/analyzeGame';
import { browserTransport } from '../engine/engine';
import { db, type SavedGame } from './db';
import { engineCount, getSettings } from './settings';
import { saveOnServer } from './sync';

let book: Promise<OpeningBook> | undefined;
export function openingBook() {
  book ??= loadOpenings().catch(error => {
    book = undefined; // try again next time
    throw error;
  });
  return book;
}

/** The saved review of a game. Labels are redone when the rules have changed. */
export async function savedReview(id: string, game: Game): Promise<Review | undefined> {
  const stored = await db.review(id);
  if (!stored || stored.version === REVIEW_VERSION) return stored;
  const fresh = buildReview(game, stored.evals, await openingBook(), stored.depth);
  await db.saveReview(id, fresh);
  return fresh;
}

export async function reviewGame(
  id: string,
  game: Game,
  options: { depth: number; signal?: AbortSignal; onEval?: (index: number, result: PositionEval) => void },
): Promise<Review> {
  const evals = await analyzeGame(game, { ...options, engines: engineCount(), createTransport: browserTransport });
  const review = buildReview(game, evals, await openingBook(), options.depth);
  await db.saveReview(id, review);
  void saveOnServer(id, review);
  return review;
}

/*
 * The queue reviews many games one by one while you use the rest of the app.
 * A game you open yourself goes first: the queue waits until it is done.
 */
export type QueueState = { waiting: number; done: number; error: string };

let state: QueueState = { waiting: 0, done: 0, error: '' };
let queue: SavedGame[] = [];
let isRunning = false;
let inFront = 0;
let current: AbortController | null = null;
const listeners = new Set<() => void>();

function update(changes: Partial<QueueState>) {
  state = { ...state, ...changes };
  listeners.forEach(listener => listener());
}

async function work() {
  if (isRunning) return;
  isRunning = true;
  while (queue.length > 0 && inFront === 0) {
    const saved = queue[0]!;
    current = new AbortController();
    try {
      if (!(await db.review(saved.id))) {
        await reviewGame(saved.id, parseGame(saved.pgn), { depth: getSettings().depth, signal: current.signal });
      }
      queue = queue.filter(game => game !== saved);
      update({ waiting: queue.length, done: state.done + 1 });
    } catch (problem) {
      if ((problem as Error).name === 'AbortError') continue; // stopped or paused
      queue = queue.filter(game => game !== saved);
      update({ waiting: queue.length, error: (problem as Error).message });
    }
  }
  current = null;
  isRunning = false;
}

export function reviewMany(games: SavedGame[]) {
  if (queue.length === 0) state = { waiting: 0, done: 0, error: '' };
  queue = [...queue, ...games.filter(game => !queue.some(other => other.id === game.id))];
  update({ waiting: queue.length });
  void work();
}

export function stopQueue() {
  queue = [];
  current?.abort();
  update({ waiting: 0 });
}

/** Pauses the queue while something else needs the engine. Returns "resume". */
export function takePriority() {
  inFront++;
  current?.abort();
  let isReleased = false;
  return () => {
    if (isReleased) return;
    isReleased = true;
    inFront--;
    // The paused loop may still be ending, so start again just after it.
    setTimeout(() => void work(), 50);
  };
}

export function useQueue() {
  return useSyncExternalStore(
    listener => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state,
  );
}
