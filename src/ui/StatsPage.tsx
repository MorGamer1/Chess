import { useEffect, useMemo, useState } from 'react';
import { LABELS } from '../analysis/labels';
import { average, type Stage } from '../analysis/phases';
import type { Color, Label } from '../analysis/types';
import { db } from '../data/db';
import { reviewMany, useQueue } from '../data/runReview';
import { useSettings } from '../data/settings';
import { useSync } from '../data/sync';
import { loadReviewedGames, summarize, type IdeaRow, type MissedMove, type ReviewedGame, type Row, type Stats } from '../data/stats';
import { Badge } from './Badge';
import { Board } from './Board';

const SHOWN_LABELS: Label[] = ['brilliant', 'great', 'tricky', 'inaccuracy', 'mistake', 'miss', 'blunder'];

export function StatsPage() {
  const { username } = useSettings();
  const owner = username.toLowerCase();
  const { waiting, done } = useQueue();
  const { received } = useSync();
  const [games, setGames] = useState<ReviewedGame[]>();
  const [error, setError] = useState('');
  const [timeClass, setTimeClass] = useState('all');

  useEffect(() => {
    let active = true;
    loadReviewedGames(owner)
      .then(list => active && setGames(list))
      .catch(problem => active && setError((problem as Error).message));
    return () => {
      active = false;
    };
  }, [owner, done, received]);

  const shown = useMemo(
    () => (games ?? []).filter(({ saved }) => timeClass === 'all' || saved.timeClass === timeClass),
    [games, timeClass],
  );
  const stats = useMemo(() => summarize(shown), [shown]);

  async function reviewMore() {
    const reviewed = await db.reviewedIds();
    reviewMany((await db.gamesOf(owner)).filter(game => !reviewed.has(game.id)).slice(0, 10));
  }

  if (error) return <p className="error">{error}</p>;
  if (!games) return <p className="loading">Reading your games…</p>;

  const classes = [...new Set(games.map(({ saved }) => saved.timeClass))].sort();
  const more = (
    <button onClick={() => void reviewMore()} disabled={waiting > 0}>
      {waiting > 0 ? `Reviewing, ${waiting} to go` : 'Review 10 more games'}
    </button>
  );

  if (games.length === 0) {
    return (
      <div className="stats-page">
        <h1>Stats</h1>
        <p className="lead">
          {username
            ? 'Review some games first. The more you review, the more this page can tell you.'
            : 'Add your Chess.com username on the Games page first.'}
        </p>
        {username ? more : <a href="#/">Go to Games</a>}
      </div>
    );
  }

  return (
    <div className="stats-page">
      <div className="section-head">
        <h1>Stats of {username}</h1>
        <div className="coach-buttons">
          {classes.length > 1 && (
            <select aria-label="Time control" value={timeClass} onChange={event => setTimeClass(event.target.value)}>
              <option value="all">All time controls</option>
              {classes.map(name => (
                <option key={name} value={name}>
                  {name.charAt(0).toUpperCase() + name.slice(1)}
                </option>
              ))}
            </select>
          )}
          {more}
        </div>
      </div>

      <dl className="tiles">
        <Tile name="Reviewed games" value={String(shown.length)} />
        <Tile name="Won, drawn, lost" value={[1, 0.5, 0].map(p => stats.points.filter(x => x === p).length).join(' / ')} />
        <Tile name="Accuracy" value={stats.accuracy?.toFixed(1) ?? '–'} />
        <Tile
          name="Opponent errors punished"
          value={stats.chances ? `${Math.round((stats.punished / stats.chances) * 100)}%` : '–'}
          note={`${stats.punished} of ${stats.chances}`}
        />
        <Tile
          name="Winning games you won"
          value={stats.winning ? `${stats.converted} of ${stats.winning}` : '–'}
        />
        <Tile name="Losing games you saved" value={stats.losing ? `${stats.saved} of ${stats.losing}` : '–'} />
      </dl>

      <GameFlow stats={stats} />
      <Ideas stats={stats} />
      <AccuracyLine games={shown} />

      <div className="bar-groups">
        <Bars title="By colour" rows={stats.colors} unit="games" />
        <Bars title="By time control" rows={stats.timeClasses} unit="games" />
        <Bars title="By time on the clock" rows={stats.clock} unit="moves" />
      </div>

      <section>
        <h2>Moves per game</h2>
        <ul className="label-counts">
          {SHOWN_LABELS.map(label => (
            <li key={label}>
              <Badge label={label} />
              <strong>{(stats.labels[label] / Math.max(1, shown.length)).toFixed(1)}</strong>
              <span>{LABELS[label].name}</span>
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h2>Openings</h2>
        <div className="opening-tables">
          <Openings color="w" stats={stats} />
          <Openings color="b" stats={stats} />
        </div>
      </section>

      <section>
        <h2>Your brilliant moves</h2>
        {stats.brilliants.length === 0 ? (
          <p>None in these games yet.</p>
        ) : (
          <ul className="brilliants">
            {stats.brilliants.slice(0, 12).map(({ item, index }) => {
              const ply = item.game.plies[index]!;
              const rival = item.color === 'w' ? item.saved.black.name : item.saved.white.name;
              return (
                <li key={`${item.saved.id}/${index}`}>
                  <a href={`#/game/${encodeURIComponent(item.saved.id)}/${index + 1}`}>
                    <Board fen={ply.fenAfter} lastMove={ply.uci} label="brilliant" orientation={item.color} viewOnly />
                    <strong>{ply.san}</strong> <small>against {rival}</small>
                  </a>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

function Tile({ name, value, note }: { name: string; value: string; note?: string }) {
  return (
    <div>
      <dt>{name}</dt>
      <dd>
        {value} {note && <small>{note}</small>}
      </dd>
    </div>
  );
}

const PRACTICE: Record<Stage, { theme: string; name: string }> = {
  Opening: { theme: 'hangingPiece', name: 'hanging pieces' },
  'Early middlegame': { theme: 'fork', name: 'forks' },
  'Late middlegame': { theme: 'deflection', name: 'deflections' },
  Endgame: { theme: 'rookEndgame', name: 'rook endgames' },
};

/** Where in the game you lose the most, from the first move to the last. */
function GameFlow({ stats }: { stats: Stats }) {
  const rows = stats.stages.filter(row => row.moves > 0);
  const known = rows.filter(row => row.moves >= 20);
  const worst = known.length > 1 ? known.reduce((most, row) => (row.cost > most.cost ? row : most)) : null;
  const highest = Math.max(...rows.map(row => row.cost), 0.01);
  return (
    <section>
      <h2>Where your games slip</h2>
      {worst && (
        <p className="insight">
          You lose the most in the <strong>{worst.name.toLowerCase()}</strong>: about {worst.cost.toFixed(2)} points a
          game. <a href={`#/puzzles/${PRACTICE[worst.name].theme}`}>Practise {PRACTICE[worst.name].name}</a>
        </p>
      )}
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th scope="col">Stage</th>
              <th scope="col" className="wide">Points lost per game</th>
              <th scope="col">Accuracy</th>
              <th scope="col">Errors in 10 moves</th>
              <th scope="col">Chance after it</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(row => (
              <tr key={row.name} title={`${row.moves} of your moves`}>
                <th scope="row">{row.name}</th>
                <td className="wide">
                  <span className="cost">
                    <span className="track">
                      <i style={{ width: `${(row.cost / highest) * 100}%` }} />
                    </span>
                    {row.cost.toFixed(2)}
                  </span>
                </td>
                <td>{row.accuracy?.toFixed(0)}</td>
                <td>{row.errors.toFixed(1)}</td>
                <td>{row.standing === null ? '–' : `${Math.round(row.standing * 100)}%`}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="chart-note">
        A win is 1 point. The chance after a stage is your average chance of scoring when it ends, where 50% is level.
      </p>
    </section>
  );
}

/** The tactics behind your mistakes: what you didn't see, and what you let the opponent do. */
function Ideas({ stats }: { stats: Stats }) {
  const total = (row: IdeaRow) => row.missed.length + row.allowed.length;
  const highest = Math.max(...stats.ideas.map(total), 1);
  return (
    <section>
      <h2>Ideas you miss the most</h2>
      {stats.ideas.length === 0 ? (
        <p>No tactical mistakes in these games.</p>
      ) : (
        <>
          <p className="key">
            <i className="missed" /> You missed it <i className="allowed" /> You let the opponent have it
          </p>
          <ul className="ideas">
            {stats.ideas.map(row => (
              <li key={row.idea}>
                <details>
                  <summary>
                    <strong>{row.name}</strong>
                    <span className="stack" aria-hidden="true">
                      {row.missed.length > 0 && <i className="missed" style={{ width: `${(row.missed.length / highest) * 100}%` }} />}
                      {row.allowed.length > 0 && <i className="allowed" style={{ width: `${(row.allowed.length / highest) * 100}%` }} />}
                    </span>
                    <small>
                      {row.missed.length} missed, {row.allowed.length} allowed
                    </small>
                  </summary>
                  <p>
                    <a href={`#/puzzles/${row.theme}`}>Practise with puzzles</a>
                  </p>
                  <Moments name="Missed" moves={row.missed} />
                  <Moments name="Allowed" moves={row.allowed} />
                </details>
              </li>
            ))}
          </ul>
        </>
      )}
      {stats.quiet > 0 && (
        <p className="chart-note">
          Another {stats.quiet} {stats.quiet === 1 ? 'mistake was' : 'mistakes were'} about the position, not about
          winning or losing material.
        </p>
      )}
    </section>
  );
}

function Moments({ name, moves }: { name: string; moves: MissedMove[] }) {
  if (moves.length === 0) return null;
  return (
    <p className="moments">
      {name}:{' '}
      {moves.slice(0, 8).map(({ gameId, ply }, i) => (
        <a key={`${gameId}/${ply}`} href={`#/game/${encodeURIComponent(gameId)}/${ply}`}>
          example {i + 1}
        </a>
      ))}
    </p>
  );
}

function Bars({ title, rows, unit }: { title: string; rows: Row[]; unit: string }) {
  const known = rows.filter(row => row.value !== null);
  if (known.length === 0) return null;
  return (
    <section>
      <h2>{title}</h2>
      <ul className="bars-list">
        {known.map(row => (
          <li key={row.name} title={`${row.name}: ${row.value!.toFixed(1)} accuracy over ${row.count} ${unit}`}>
            <span>{row.name}</span>
            <span className="track">
              <i style={{ width: `${row.value}%` }} />
            </span>
            <strong>{row.value!.toFixed(0)}</strong>
            <small>
              {row.count} {row.count === 1 ? unit.slice(0, -1) : unit}
            </small>
          </li>
        ))}
      </ul>
    </section>
  );
}

const WIDTH = 800;
const HEIGHT = 160;

/** Accuracy game by game, oldest first. Each point opens its game. */
function AccuracyLine({ games }: { games: ReviewedGame[] }) {
  const [hovered, setHovered] = useState<number | null>(null);
  const points = games
    .slice(0, 60)
    .reverse()
    .flatMap(item => {
      const accuracy = item.review.accuracy[item.color];
      return accuracy === null ? [] : [{ item, accuracy }];
    });
  if (points.length < 3) return null;

  const low = Math.max(0, Math.floor((Math.min(...points.map(point => point.accuracy)) - 5) / 10) * 10);
  const x = (index: number) => (index / (points.length - 1)) * WIDTH;
  const y = (accuracy: number) => HEIGHT - ((accuracy - low) / (100 - low)) * HEIGHT;
  const path = points.map((point, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(point.accuracy).toFixed(1)}`).join('');
  const mean = average(points.map(point => point.accuracy))!;
  const active = hovered === null ? null : points[hovered];

  return (
    <section>
      <h2>Accuracy, game by game</h2>
      <p className="chart-note" aria-live="off">
        {active
          ? `${active.accuracy.toFixed(1)} against ${active.item.color === 'w' ? active.item.saved.black.name : active.item.saved.white.name}, ${new Date(active.item.saved.endedAt).toLocaleDateString(undefined, { dateStyle: 'medium' })}`
          : `Last ${points.length} reviewed games, newest on the right. The dashed line is the average, ${mean.toFixed(1)}.`}
      </p>
      <div className="line-chart">
        <span className="tick top">100</span>
        <span className="tick bottom">{low}</span>
        <div className="plot" onPointerLeave={() => setHovered(null)}>
          <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none" aria-hidden="true">
            <line x1="0" x2={WIDTH} y1={y(mean)} y2={y(mean)} className="average" />
            <path d={path} />
          </svg>
          {points.map((point, i) => (
            <a
              key={point.item.saved.id}
              href={`#/game/${encodeURIComponent(point.item.saved.id)}`}
              aria-label={`Accuracy ${point.accuracy.toFixed(1)}, open the game`}
              onPointerEnter={() => setHovered(i)}
              onFocus={() => setHovered(i)}
              onBlur={() => setHovered(null)}
              style={{ left: `${(x(i) / WIDTH) * 100}%`, top: `${(y(point.accuracy) / HEIGHT) * 100}%` }}
            />
          ))}
        </div>
      </div>
    </section>
  );
}

function Openings({ color, stats }: { color: Color; stats: Stats }) {
  const rows = stats.openings.filter(row => row.color === color).slice(0, 8);
  if (rows.length === 0) return null;
  return (
    <table>
      <caption>{color === 'w' ? 'With White' : 'With Black'}</caption>
      <thead>
        <tr>
          <th scope="col">Opening</th>
          <th scope="col">Games</th>
          <th scope="col">Score</th>
          <th scope="col">Accuracy</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(row => (
          <tr key={row.name}>
            <th scope="row">{row.name}</th>
            <td>{row.points.length}</td>
            <td>{Math.round(average(row.points)! * 100)}%</td>
            <td>{average(row.accuracy)?.toFixed(0) ?? '–'}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
