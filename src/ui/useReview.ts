import { useEffect, useState } from 'react';
import type { Game, PositionEval, Review } from '../analysis/types';
import { parseGame } from '../chess/game';
import { db, type SavedGame } from '../data/db';
import { reviewGame, savedReview, takePriority } from '../data/runReview';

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
    let release = () => {};
    setError('');
    setPartial([]);

    async function start() {
      const found = await db.game(id);
      if (!found) throw new Error("This game isn't saved in this browser. Go back and load it again.");
      const parsed = parseGame(found.pgn);
      if (abort.signal.aborted) return;
      setSaved(found);
      setGame(parsed);

      const stored = run.force ? undefined : await savedReview(id, parsed);
      if (abort.signal.aborted) return;
      setReview(stored);
      if (stored) return;

      release = takePriority();
      const fresh = await reviewGame(id, parsed, {
        depth: run.depth,
        signal: abort.signal,
        onEval: (index, result) =>
          setPartial(list => {
            const copy = [...list];
            copy[index] = result;
            return copy;
          }),
      });
      if (!abort.signal.aborted) setReview(fresh);
    }

    start()
      .catch(problem => {
        if (!abort.signal.aborted) setError((problem as Error).message);
      })
      .finally(() => release());
    return () => abort.abort();
  }, [id, run]);

  const evals = review?.evals ?? partial;
  const total = game ? game.plies.length + 1 : 0;
  const progress = total ? evals.filter(Boolean).length / total : 0;
  return { saved, game, review, evals, progress, error, analyzeAgain: (depth: number) => setRun({ depth, force: true }) };
}
