import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { stopQueue, useQueue } from '../data/runReview';
import { useSettings } from '../data/settings';
import { syncPlayer } from '../data/sync';
import { GamesPage } from './GamesPage';
import { applyLook } from './look';
import { PuzzlesPage } from './PuzzlesPage';
import { ReviewPage } from './ReviewPage';
import { SettingsDialog } from './SettingsDialog';
import { StatsPage } from './StatsPage';

/** The page is chosen by the part of the address after "#". */
function useHash() {
  const [hash, setHash] = useState(location.hash);
  useEffect(() => {
    const update = () => {
      setHash(location.hash);
      scrollTo(0, 0);
    };
    addEventListener('hashchange', update);
    return () => removeEventListener('hashchange', update);
  }, []);
  return hash;
}

export function App() {
  const [, page = '', id = '', move] = useHash().split('/').map(decodeURIComponent);
  const dialog = useRef<HTMLDialogElement>(null);
  const queue = useQueue();
  const { board, pieces, username } = useSettings();
  useEffect(() => void syncPlayer(username), [username]);
  useLayoutEffect(() => applyLook(board, pieces), [board, pieces]);

  const link = (target: string, name: string, isCurrent: boolean) => (
    <a href={target} aria-current={isCurrent ? 'page' : undefined}>
      {name}
    </a>
  );

  return (
    <>
      <header className="top">
        <a href="#/" className="logo">
          Chess Review
        </a>
        <nav aria-label="Pages">
          {link('#/', 'Games', page === '' || page === 'game')}
          {link('#/puzzles', 'Puzzles', page === 'puzzles')}
          {link('#/stats', 'Stats', page === 'stats')}
        </nav>
        {queue.waiting > 0 && (
          <span className="queue" role="status">
            Reviewing, {queue.waiting} to go
            <button className="quiet" onClick={stopQueue}>
              Stop
            </button>
          </span>
        )}
        <button className="quiet settings-button" onClick={() => dialog.current?.showModal()}>
          Settings
        </button>
      </header>
      <main>
        {page === 'game' && id ? (
          <ReviewPage key={`${id}/${move ?? ''}`} id={id} startAt={Number(move) || 0} />
        ) : page === 'puzzles' ? (
          <PuzzlesPage key={`${id}/${move ?? ''}`} set={id} gameId={move} />
        ) : page === 'stats' ? (
          <StatsPage />
        ) : (
          <GamesPage />
        )}
      </main>
      <footer>
        Analysis by <a href="https://stockfishchess.org">Stockfish 19</a> (
        <a href="https://github.com/nmrugg/stockfish.js">Stockfish.js</a>, <a href="/engine/LICENSE.txt">GPL v3</a>
        ). Puzzles, sounds and pieces from <a href="https://lichess.org">Lichess</a> (
        <a href="/pieces/CREDITS.md">credits</a>). Not affiliated with Chess.com.{' '}
        <a href="https://github.com/MorGamer1/Chess">Source code</a>
      </footer>
      <SettingsDialog ref={dialog} />
    </>
  );
}
