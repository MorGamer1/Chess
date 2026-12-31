import { Chess } from 'chess.js';
import { useCallback, useEffect, useState } from 'react';
import { exportPgn, numberMoves } from '../analysis/exportPgn';
import { toSan } from '../analysis/explain';
import { LABELS } from '../analysis/labels';
import { formatScore, whiteChance } from '../analysis/score';
import type { Color, Game, PositionEval, Score } from '../analysis/types';
import type { SavedGame } from '../data/db';
import { DEPTHS, settings } from '../data/settings';
import { Badge } from './Badge';
import { Board } from './Board';
import { EvalGraph } from './EvalGraph';
import { MoveSheet } from './MoveSheet';
import { Summary } from './Summary';
import { useLiveEngine } from './useLiveEngine';
import { useReview } from './useReview';

const CAN_IMPROVE = new Set(['good', 'tricky', 'inaccuracy', 'mistake', 'miss', 'blunder']);

/** Moves tried out on the board, starting from a position of the game. */
type Tryout = { from: number; moves: string[] };

export function ReviewPage({ id }: { id: string }) {
  const { saved, game, review, evals, progress, error, analyzeAgain } = useReview(id, settings.depth);
  const [current, setCurrent] = useState(0); // 0 is the start, 1 is after the first move
  const [tryout, setTryout] = useState<Tryout | null>(null);
  const [flipped, setFlipped] = useState(false);

  const last = game?.plies.length ?? 0;
  const select = useCallback(
    (index: number) => {
      setTryout(null);
      setCurrent(Math.min(last, Math.max(0, index)));
    },
    [last],
  );

  // Going back inside a tryout takes back its moves before leaving it.
  const back = useCallback(() => {
    if (tryout && tryout.moves.length > 1) setTryout({ ...tryout, moves: tryout.moves.slice(0, -1) });
    else if (tryout) select(tryout.from);
    else select(current - 1);
  }, [tryout, current, select]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if ((event.target as HTMLElement).closest('input, select, textarea')) return;
      if (event.key === 'ArrowLeft') back();
      else if (event.key === 'ArrowRight') {
        if (!tryout) select(current + 1);
      } else if (event.key === 'Home') select(0);
      else if (event.key === 'End') select(last);
      else if (event.key === 'f') setFlipped(value => !value);
      else return;
      event.preventDefault();
    }
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [back, select, current, last, tryout]);

  const position = tryout && game ? tryoutPosition(game, tryout) : null;
  const live = useLiveEngine(position && !position.isOver ? position : null);

  if (error && !game) {
    return (
      <p className="error" role="alert">
        {error}
      </p>
    );
  }
  if (!saved || !game) return <p className="loading">Opening the game…</p>;

  const ply = game.plies[current - 1];
  const move = review?.moves[current - 1];
  const fen = position?.fen ?? ply?.fenAfter ?? game.startFen;
  const shownEval = position ? (position.isOver ? position.over : live.result) : evals[current];
  const ownerIsBlack = saved.black.name.toLowerCase() === saved.owner;
  const orientation: Color = ownerIsBlack !== flipped ? 'b' : 'w';
  const bestMove = evals[current - 1]?.lines[0]?.pv[0];
  const showBest = !tryout && move !== undefined && CAN_IMPROVE.has(move.label) && bestMove !== ply?.uci;

  function play(uci: string) {
    if (tryout) setTryout({ ...tryout, moves: [...tryout.moves, uci] });
    else if (game!.plies[current]?.uci === uci) select(current + 1);
    else setTryout({ from: current, moves: [uci] });
  }

  function download() {
    const link = document.createElement('a');
    const url = URL.createObjectURL(new Blob([exportPgn(game!, review!)], { type: 'application/x-chess-pgn' }));
    link.href = url;
    link.download = `${saved!.white.name}-${saved!.black.name}-review.pgn`.replace(/[^\w.-]+/g, '_');
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const top: Color = orientation === 'w' ? 'b' : 'w';
  return (
    <div className="review-page">
      <h1 className="visually-hidden">
        {saved.white.name} against {saved.black.name}
      </h1>
      <section className="board-side" aria-label="Board">
        <PlayerBar color={top} saved={saved} game={game} current={current} />
        <div className="board-row">
          <EvalBar score={shownEval?.score} orientation={orientation} />
          <Board
            fen={fen}
            orientation={orientation}
            lastMove={position?.lastMove ?? ply?.uci}
            label={tryout ? undefined : move?.label}
            arrow={showBest ? bestMove : undefined}
            onMove={play}
          />
        </div>
        <PlayerBar color={orientation} saved={saved} game={game} current={current} />
        <nav className="controls" aria-label="Moves">
          <button onClick={() => select(0)} aria-label="First move" disabled={current === 0 && !tryout}>
            ⏮︎
          </button>
          <button onClick={back} aria-label="Previous move" disabled={current === 0 && !tryout}>
            ◀︎
          </button>
          <button onClick={() => select(current + 1)} aria-label="Next move" disabled={current === last || !!tryout}>
            ▶︎
          </button>
          <button onClick={() => select(last)} aria-label="Last move" disabled={current === last && !tryout}>
            ⏭︎
          </button>
          <button onClick={() => setFlipped(!flipped)}>Flip board</button>
        </nav>
      </section>

      <section className="moves-side" aria-label="Moves and analysis">
        <div className="coach" aria-live="polite">
          {tryout && position ? (
            <>
              <h2>Trying another line</h2>
              <p>{position.text}</p>
              <button onClick={() => select(tryout.from)}>Back to the game</button>
              {live.error && <p className="error">{live.error}</p>}
            </>
          ) : move && ply ? (
            <>
              <h2>
                <Badge label={move.label} />
                {numberMoves([ply.san], ply.moveNumber, ply.color === 'w')} <span>{LABELS[move.label].name}</span>
              </h2>
              <p>{move.note}</p>
              {showBest && bestMove && (
                <button onClick={() => setTryout({ from: current - 1, moves: [bestMove] })}>Show the best move</button>
              )}
            </>
          ) : error ? (
            <>
              <p className="error" role="alert">
                {error}
              </p>
              <button onClick={() => analyzeAgain(settings.depth)}>Try again</button>
            </>
          ) : review ? (
            <>
              <h2>{review.opening ?? 'Ready'}</h2>
              <p>Step through the moves with the arrow keys, or move a piece to try your own idea.</p>
            </>
          ) : (
            <>
              <h2>Analysing the game</h2>
              <progress value={progress} aria-label="Analysis" />
              <p>{Math.round(progress * 100)}% done. Keep this tab open.</p>
            </>
          )}
        </div>
        <EngineLines fen={fen} result={shownEval} waiting={!!tryout && !position?.isOver} />
        <EvalGraph game={game} evals={evals} moves={review?.moves} current={current} onSelect={select} />
        <MoveSheet game={game} moves={review?.moves} current={tryout ? tryout.from : current} onSelect={select} />
      </section>

      <aside className="summary-side">
        {review ? (
          <>
            <Summary saved={saved} game={game} review={review} onSelect={select} />
            <div className="actions">
              <button className="primary" onClick={download}>
                Download reviewed PGN
              </button>
              {saved.url?.startsWith('https://') && <a href={saved.url}>Open on Chess.com</a>}
              <DepthPicker key={review.depth} depth={review.depth} onPick={analyzeAgain} />
            </div>
          </>
        ) : (
          <p className="pending">The summary appears here when the analysis is done.</p>
        )}
      </aside>
    </div>
  );
}

function tryoutPosition(game: Game, tryout: Tryout) {
  const startOfTry = game.plies[tryout.from]?.fenBefore ?? game.plies.at(-1)!.fenAfter;
  const chess = new Chess(startOfTry);
  const number = Number(startOfTry.split(' ')[5]);
  const whiteFirst = chess.turn() === 'w';
  const sans = tryout.moves.map(uci => chess.move(uci).san);
  const isOver = chess.isGameOver();
  const value = !chess.isCheckmate() ? 0 : chess.turn() === 'b' ? 1 : -1;
  const over: PositionEval = { depth: 0, lines: [], score: { kind: 'over', value } };
  return {
    startFen: game.startFen,
    moves: [...game.plies.slice(0, tryout.from).map(ply => ply.uci), ...tryout.moves],
    turn: chess.turn(),
    fen: chess.fen(),
    lastMove: tryout.moves.at(-1),
    text: numberMoves(sans, number, whiteFirst),
    isOver,
    over,
  };
}

function PlayerBar({ color, saved, game, current }: { color: Color; saved: SavedGame; game: Game; current: number }) {
  const side = color === 'w' ? saved.white : saved.black;
  const clock = game.plies.slice(0, current).findLast(ply => ply.color === color)?.clock;
  return (
    <div className="player">
      <i className={`disc ${color}`} />
      <strong>{side.name}</strong>
      {side.rating && <small>{side.rating}</small>}
      {clock !== undefined && <span className="clock">{formatClock(clock)}</span>}
    </div>
  );
}

function formatClock(seconds: number) {
  const pad = (value: number) => String(value).padStart(2, '0');
  const whole = Math.floor(seconds);
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor(whole / 60) % 60;
  return hours ? `${hours}:${pad(minutes)}:${pad(whole % 60)}` : `${minutes}:${pad(whole % 60)}`;
}

function EvalBar({ score, orientation }: { score?: Score; orientation: Color }) {
  const chance = score ? whiteChance(score) : 0.5;
  return (
    <div className={`eval-bar ${orientation === 'b' ? 'flipped' : ''}`} role="img" aria-label={`Evaluation ${score ? formatScore(score) : 'not ready'}`}>
      <div style={{ height: `${chance * 100}%` }} />
      {score && <span className={chance >= 0.5 ? 'white-ahead' : 'black-ahead'}>{formatScore(score).replace(/^[+-]/, '')}</span>}
    </div>
  );
}

/** What the engine would play from the position on the board. */
function EngineLines({ fen, result, waiting }: { fen: string; result?: PositionEval; waiting: boolean }) {
  const parts = fen.split(' ');
  return (
    <ol className="engine-lines" aria-label="Best moves from here">
      {[0, 1].map(index => {
        const line = result?.lines[index];
        if (!line) return <li key={index}>{index === 0 && !result && waiting ? 'Thinking…' : '\u00a0'}</li>;
        return (
          <li key={index}>
            <b>{formatScore(line.score)}</b> {numberMoves(toSan(fen, line.pv), Number(parts[5]), parts[1] === 'w')}
          </li>
        );
      })}
    </ol>
  );
}

function DepthPicker({ depth, onPick }: { depth: number; onPick: (depth: number) => void }) {
  const [chosen, setChosen] = useState(depth);
  return (
    <div className="depth">
      <label htmlFor="depth">Analysis strength</label>
      <select id="depth" value={chosen} onChange={event => setChosen(Number(event.target.value))}>
        {DEPTHS.map(({ value, name }) => (
          <option key={value} value={value}>
            {name} (depth {value})
          </option>
        ))}
      </select>
      {chosen !== depth && (
        <button
          onClick={() => {
            settings.depth = chosen;
            onPick(chosen);
          }}
        >
          Analyse again
        </button>
      )}
    </div>
  );
}
