import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { Review } from '../analysis/types';
import { parseGame } from '../chess/game';
import { downloadMonth, isUsername, listMonths } from '../data/chesscom';
import { db, PASTED, type SavedGame } from '../data/db';
import { reviewMany, useQueue } from '../data/runReview';
import { changeSettings, getSettings } from '../data/settings';
import { useSync } from '../data/sync';

const PAGE_SIZE = 30;

export function GamesPage() {
  const [owner, setOwner] = useState(getSettings().username);
  const [input, setInput] = useState(getSettings().username);
  const [games, setGames] = useState<SavedGame[]>([]);
  const [months, setMonths] = useState<string[]>([]); // not downloaded yet
  const [shown, setShown] = useState(PAGE_SIZE);
  const [timeClass, setTimeClass] = useState('all');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // Only the latest player asked for may change the page.
  const request = useRef(0);

  async function load(name: string) {
    const current = ++request.current;
    const isCurrent = () => current === request.current;
    setError('');
    setShown(PAGE_SIZE);
    setTimeClass('all');
    setMonths([]);
    setBusy(true);
    try {
      const saved = await db.gamesOf(name.toLowerCase());
      if (isCurrent()) setGames(saved);
      const available = await listMonths(name);
      // Newest months first, until there is something to show.
      let next = 0;
      let list = saved;
      while (next < available.length && (next === 0 || list.length === 0)) {
        await downloadMonth(name, available[next++]!);
        list = await db.gamesOf(name.toLowerCase());
      }
      if (!isCurrent()) return;
      setGames(list);
      setMonths(available.slice(next));
    } catch (problem) {
      if (isCurrent()) setError((problem as Error).message);
    } finally {
      if (isCurrent()) setBusy(false);
    }
  }

  useEffect(() => {
    if (owner) void load(owner);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [owner]);

  // Analyses from another device may belong to months that aren't loaded yet.
  const { received } = useSync();
  useEffect(() => {
    let active = true;
    if (received > 0 && owner) void db.gamesOf(owner.toLowerCase()).then(list => active && setGames(list));
    return () => {
      active = false;
    };
  }, [received, owner]);

  function submit(event: FormEvent) {
    event.preventDefault();
    const name = input.trim();
    if (!isUsername(name)) return setError('Type a Chess.com username: letters, numbers, - and _.');
    changeSettings({ username: name });
    if (name === owner) void load(name);
    else setOwner(name);
  }

  async function showMore() {
    setShown(shown + PAGE_SIZE);
    if (visible.length > shown + PAGE_SIZE || months.length === 0) return;
    const current = request.current;
    setBusy(true);
    setError('');
    try {
      await downloadMonth(owner, months[0]!);
      const list = await db.gamesOf(owner.toLowerCase());
      if (current !== request.current) return;
      setGames(list);
      setMonths(months.slice(1));
    } catch (problem) {
      if (current === request.current) setError((problem as Error).message);
    } finally {
      if (current === request.current) setBusy(false);
    }
  }

  const queue = useQueue();
  async function reviewNext() {
    const reviewed = await db.reviewedIds();
    reviewMany(visible.filter(game => !reviewed.has(game.id)).slice(0, 10));
  }

  const timeClasses = [...new Set(games.map(game => game.timeClass))].sort();
  const visible = games.filter(game => timeClass === 'all' || game.timeClass === timeClass);

  return (
    <div className="games-page">
      <section className="intro">
        <h1>Review your chess games</h1>
        <form onSubmit={submit} className="find">
          <label htmlFor="username">Chess.com username</label>
          <input
            id="username"
            value={input}
            onChange={event => setInput(event.target.value)}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
          />
          <button className="primary" disabled={busy}>
            {busy ? 'Loading…' : 'Get games'}
          </button>
        </form>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </section>

      {owner && (games.length > 0 || !busy) && (
        <section>
          <div className="section-head">
            <h2>Games of {owner}</h2>
            <button onClick={reviewNext} disabled={queue.waiting > 0}>
              {queue.waiting > 0 ? `Reviewing, ${queue.waiting} to go` : 'Review the next 10'}
            </button>
            {timeClasses.length > 1 && (
              <select aria-label="Time control" value={timeClass} onChange={event => setTimeClass(event.target.value)}>
                <option value="all">All time controls</option>
                {timeClasses.map(name => (
                  <option key={name} value={name}>
                    {capitalize(name)}
                  </option>
                ))}
              </select>
            )}
          </div>
          <SavedNote owner={owner} />
          {visible.length === 0 && !error && <p>No finished games of standard chess here yet.</p>}
          <GameList games={visible.slice(0, shown)} />
          {(visible.length > shown || months.length > 0) && (
            <button onClick={showMore} disabled={busy}>
              {busy ? 'Loading…' : 'Show older games'}
            </button>
          )}
        </section>
      )}
      <PastedGames />
    </div>
  );
}

/** Says where the analyses of this player are kept. */
function SavedNote({ owner }: { owner: string }) {
  const { player, isSaved, isBusy, count, error } = useSync();
  if (player !== owner.toLowerCase()) return null;
  if (error) return <p className="error">{error} It tries again when you reload the page.</p>;
  if (!isSaved) return <p className="saved-note">The analyses of this player stay in this browser.</p>;
  return (
    <p className="saved-note" role="status">
      {isBusy ? 'Comparing with the server: ' : ''}
      {count} {count === 1 ? 'analysis' : 'analyses'} saved on the server, for all your devices.
    </p>
  );
}

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** "Won", "Lost" or "Drew" for the owner; the plain result for pasted games. */
function outcomeOf(game: SavedGame) {
  if (game.owner === PASTED) return { text: game.result.replaceAll('1/2', '½'), kind: 'draw' };
  if (game.result === '1/2-1/2') return { text: 'Drew', kind: 'draw' };
  const isWhite = game.white.name.toLowerCase() === game.owner;
  return (game.result === '1-0') === isWhite ? { text: 'Won', kind: 'won' } : { text: 'Lost', kind: 'lost' };
}

function GameList({ games, onDelete }: { games: SavedGame[]; onDelete?: (id: string) => void }) {
  const [reviews, setReviews] = useState<Record<string, Review | undefined>>({});
  const ids = games.map(game => game.id).join();
  const { done } = useQueue(); // a finished review changes the list
  const { received } = useSync(); // and so do reviews from the server

  useEffect(() => {
    let active = true;
    void Promise.all(games.map(async game => [game.id, await db.review(game.id)] as const)).then(entries => {
      if (active) setReviews(Object.fromEntries(entries));
    });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids, done, received]);

  return (
    <ul className="game-list">
      {games.map(game => {
        const outcome = outcomeOf(game);
        const accuracy = reviews[game.id]?.accuracy;
        const side = game.white.name.toLowerCase() === game.owner ? 'w' : 'b';
        return (
          <li key={game.id}>
            <a href={`#/game/${encodeURIComponent(game.id)}`}>
              <span className={`outcome ${outcome.kind}`}>{outcome.text}</span>
              <span className="players">
                <PlayerName color="w" side={game.white} />
                <PlayerName color="b" side={game.black} />
              </span>
              <span className="when">
                {capitalize(game.timeClass)}
                <time>{new Date(game.endedAt).toLocaleDateString(undefined, { dateStyle: 'medium' })}</time>
              </span>
              <span className="state">
                {!accuracy ? (
                  'Review'
                ) : game.owner === PASTED ? (
                  'Reviewed'
                ) : (
                  <>
                    <strong>{accuracy[side]?.toFixed(1) ?? '–'}</strong> accuracy
                  </>
                )}
              </span>
            </a>
            {onDelete && (
              <button className="quiet" onClick={() => onDelete(game.id)} aria-label={`Delete ${game.white.name} against ${game.black.name}`}>
                Delete
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function PlayerName({ color, side }: { color: 'w' | 'b'; side: SavedGame['white'] }) {
  return (
    <span>
      <i className={`disc ${color}`} aria-label={color === 'w' ? 'White' : 'Black'} role="img" /> {side.name}{' '}
      {side.rating && <small>{side.rating}</small>}
    </span>
  );
}

function PastedGames() {
  const [games, setGames] = useState<SavedGame[]>([]);
  const [pgn, setPgn] = useState('');
  const [error, setError] = useState('');

  const refresh = async () => setGames(await db.gamesOf(PASTED));
  useEffect(() => void refresh(), []);

  async function add(event: FormEvent) {
    event.preventDefault();
    try {
      const { headers, finalScore } = parseGame(pgn);
      const result =
        headers.Result && headers.Result !== '*'
          ? headers.Result
          : finalScore?.value === 1 ? '1-0' : finalScore?.value === -1 ? '0-1' : '1/2-1/2';
      const now = Date.now();
      const id = `pgn-${now}`;
      const rating = (value?: string) => Number(value) || undefined;
      const known = (name?: string) => (name && name !== '?' ? name : undefined);
      await db.saveGames([
        {
          id,
          owner: PASTED,
          pgn,
          white: { name: known(headers.White) ?? 'White', rating: rating(headers.WhiteElo) },
          black: { name: known(headers.Black) ?? 'Black', rating: rating(headers.BlackElo) },
          result,
          endedAt: now,
          timeClass: 'pasted',
        },
      ]);
      location.hash = `#/game/${id}`;
    } catch (problem) {
      setError((problem as Error).message);
    }
  }

  return (
    <section>
      <details className="paste">
        <summary>Paste a PGN instead</summary>
        <form onSubmit={add}>
          <label htmlFor="pgn">PGN of a finished game</label>
          <textarea id="pgn" rows={7} value={pgn} onChange={event => setPgn(event.target.value)} spellCheck={false} />
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <button className="primary" disabled={!pgn.trim()}>
            Review this game
          </button>
        </form>
      </details>
      {games.length > 0 && (
        <>
          <h2>Pasted games</h2>
          <GameList games={games} onDelete={id => void db.deleteGame(id).then(refresh)} />
        </>
      )}
    </section>
  );
}
