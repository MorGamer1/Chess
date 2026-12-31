import { useEffect, useRef, useState } from 'react';
import type { Color, PositionEval } from '../analysis/types';
import { takePriority } from '../data/runReview';
import { browserTransport, Engine } from '../engine/engine';

/** Searches a position while you look at it. Pass null to let the engine rest. */
export function useLiveEngine(position: { startFen: string; moves: string[]; turn: Color } | null, depth = 20) {
  const [found, setFound] = useState<{ key: string; result: PositionEval }>();
  const [error, setError] = useState('');
  const engine = useRef<Promise<Engine> | null>(null);
  const lastSearch = useRef<Promise<unknown>>(Promise.resolve());
  const key = position && `${position.startFen}|${position.moves.join(' ')}`;

  useEffect(() => {
    if (!position || !key) return;
    let active = true;
    const release = takePriority();
    engine.current ??= Engine.start(browserTransport());
    const starting = engine.current;
    const show = (result: PositionEval) => active && setFound({ key, result });

    // The engine handles one search at a time, so wait for the last to stop.
    lastSearch.current = lastSearch.current
      .then(() => starting)
      .then(ready => (active ? ready.search({ ...position, depth, lines: 2, onProgress: show }).then(show) : undefined))
      .catch(problem => {
        if (active) setError((problem as Error).message);
      })
      .finally(release);

    return () => {
      active = false;
      void starting.then(ready => ready.stop()).catch(() => {});
    };
    // The key holds everything that identifies the position.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, depth]);

  useEffect(
    () => () => {
      void engine.current?.then(ready => ready.close()).catch(() => {});
      engine.current = null;
      lastSearch.current = Promise.resolve();
    },
    [],
  );

  // Never show the result of an earlier position.
  return { result: found?.key === key ? found?.result : undefined, error };
}
