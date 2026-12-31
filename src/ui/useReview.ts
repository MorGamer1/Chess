import { useEffect, useState } from 'react';
import { buildReview, REVIEW_VERSION } from '../analysis/review';
import type { Game, PositionEval, Review } from '../analysis/types';
import { parseGame } from '../chess/game';
import { loadOpenings } from '../chess/openings';
import { db, type SavedGame } from '../data/db';
import { engineCount } from '../data/settings';
import { analyzeGame } from '../engine/analyzeGame';
import { browserTransport } from '../engine/engine';

/** Loads a game and its review, and runs the engine when there is none yet. */
export function useReview(id: string, initialDepth: number) {
  const [saved, setSaved] = useState<SavedGame>();
  const [game, setGame] = useState<Game>();
  const [review, setReview] = useState<Review>();
  const [partial, setPartial] = useState<(PositionEval | undefined)[]>([]);
  const [error, setError] = useState('');
  // Asking for another depth (or trying again) starts a new run.
  const [run, setRun] = useState({ depth: initialDepth, force: false });

  useEffect(() => {
    const abort = new AbortController();
    setError('');
    setPartial([]);

    async function start() {
      const found = await db.game(id);
      if (!found) throw new Error("This game isn't saved in this browser. Go back and load it again.");
      const parsed = parseGame(found.pgn);
      if (abort.signal.aborted) return;
      setSaved(found);
      setGame(parsed);

      const book = await loadOpenings();
      const stored = await db.review(id);
      if (abort.signal.aborted) return;
      if (stored && !run.force) {
        const isCurrent = stored.version === REVIEW_VERSION;
        const ready = isCurrent ? stored : buildReview(parsed, stored.evals, book, stored.depth);
        if (!isCurrent) await db.saveReview(id, ready);
        if (!abort.signal.aborted) setReview(ready);
        return;
      }

      setReview(undefined);
      const evals = await analyzeGame(parsed, {
        depth: run.depth,
        engines: engineCount(),
        createTransport: browserTransport,
        signal: abort.signal,
        onEval: (index, result) =>
          setPartial(list => {
            const copy = [...list];
            copy[index] = result;
            return copy;
          }),
      });
      const fresh = buildReview(parsed, evals, book, run.depth);
      await db.saveReview(id, fresh);
      if (!abort.signal.aborted) setReview(fresh);
    }

    start().catch(problem => {
      if (!abort.signal.aborted) setError((problem as Error).message);
    });
    return () => abort.abort();
  }, [id, run]);

  const evals = review?.evals ?? partial;
  const total = game ? game.plies.length + 1 : 0;
  const progress = total ? evals.filter(Boolean).length / total : 0;
  return { saved, game, review, evals, progress, error, analyzeAgain: (depth: number) => setRun({ depth, force: true }) };
}
