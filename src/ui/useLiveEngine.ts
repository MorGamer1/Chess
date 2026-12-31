import { useEffect, useRef, useState } from 'react';
import type { Color, PositionEval } from '../analysis/types';
import { browserTransport, Engine } from '../engine/engine';

const LIVE_DEPTH = 20;

/** Searches a position while you look at it. Pass null to let the engine rest. */
export function useLiveEngine(position: { startFen: string; moves: string[]; turn: Color } | null) {
  const [result, setResult] = useState<PositionEval>();
  const [error, setError] = useState('');
  const engine = useRef<Promise<Engine> | null>(null);
  const lastSearch = useRef<Promise<unknown>>(Promise.resolve());
  const key = position && `${position.startFen}|${position.moves.join(' ')}`;

  useEffect(() => {
    setResult(undefined);
    if (!position) return;
    let active = true;
    engine.current ??= Engine.start(browserTransport());
    const starting = engine.current;

    // The engine handles one search at a time, so wait for the last to stop.
    lastSearch.current = lastSearch.current
      .then(() => starting)
      .then(ready => {
        if (!active) return;
        return ready
          .search({ ...position, depth: LIVE_DEPTH, lines: 2, onProgress: item => active && setResult(item) })
          .then(item => {
            if (active) setResult(item);
          });
      })
      .catch(problem => {
        if (active) setError((problem as Error).message);
      });

    return () => {
      active = false;
      void starting.then(ready => ready.stop()).catch(() => {});
    };
    // The key holds everything that identifies the position.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  useEffect(
    () => () => {
      void engine.current?.then(ready => ready.close()).catch(() => {});
      engine.current = null;
      lastSearch.current = Promise.resolve();
    },
    [],
  );

  return { result, error };
}
