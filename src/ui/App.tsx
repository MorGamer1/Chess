import { useEffect, useState } from 'react';
import { GamesPage } from './GamesPage';
import { ReviewPage } from './ReviewPage';

/** The page is chosen by the part of the address after "#". */
function useHash() {
  const [hash, setHash] = useState(location.hash);
  useEffect(() => {
    const update = () => setHash(location.hash);
    addEventListener('hashchange', update);
    return () => removeEventListener('hashchange', update);
  }, []);
  return hash;
}

export function App() {
  const gameId = useHash().match(/^#\/game\/(.+)$/)?.[1];
  return (
    <>
      <header className="top">
        <a href="#/" className="logo">
          Chess Review
        </a>
        {gameId && <a href="#/">All games</a>}
      </header>
      <main>
        {gameId ? <ReviewPage key={gameId} id={decodeURIComponent(gameId)} /> : <GamesPage />}
      </main>
      <footer>
        Analysis by <a href="https://stockfishchess.org">Stockfish 19</a> (
        <a href="https://github.com/nmrugg/stockfish.js">Stockfish.js</a>, <a href="/engine/LICENSE.txt">GPL v3</a>
        ). Not affiliated with Chess.com.
      </footer>
    </>
  );
}
