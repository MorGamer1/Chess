import { Chess } from 'chess.js';
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { formatSeconds, timeSpent } from '../analysis/clock';
import { exportPgn, numberMoves } from '../analysis/exportPgn';
import { toSan } from '../analysis/explain';
import { keyMovesOf } from '../analysis/keyMoves';
import { LABELS } from '../analysis/labels';
import { formatScore, whiteChance } from '../analysis/score';
import type { Color, Game, PositionEval, Score } from '../analysis/types';
import { passMove } from '../chess/tactics';
import { PASTED, type SavedGame } from '../data/db';
import { DEPTHS, useSettings } from '../data/settings';
import { Badge } from './Badge';
import { Board } from './Board';
import { EvalGraph } from './EvalGraph';
import { Icon } from './Icon';
import { MoveSheet } from './MoveSheet';
import { playMove, speak } from './sound';
import { Summary } from './Summary';
import { TimeGraph } from './TimeGraph';
import { useLiveEngine } from './useLiveEngine';
import { useReview } from './useReview';

const CAN_IMPROVE = new Set(['good', 'tricky', 'inaccuracy', 'mistake', 'miss', 'blunder']);

/** Moves tried out on the board, starting from a position of the game. */
type Tryout = {
  from: number;
  moves: string[];
  /** The rest of the engine's line, after the moves on the board. */
  upcoming?: string[];
  /** True while the rest plays by itself. */
  isPlaying?: boolean;
};

const STEP_DELAY = 900;

export function ReviewPage({ id, startAt }: { id: string; startAt: number }) {
  const settings = useSettings();
  const { saved, game, review, evals, progress, error, analyzeAgain } = useReview(id, settings.depth);
  const [current, setCurrent] = useState(startAt); // 0 is the start, 1 is after the first move
  const [tryout, setTryout] = useState<Tryout | null>(null);
  const [flipped, setFlipped] = useState(false);
  const [showThreat, setShowThreat] = useState(false);

  const last = game?.plies.length ?? 0;
  const select = useCallback(
    (index: number) => {
      setTryout(null);
      setCurrent(Math.min(last, Math.max(0, index)));
    },
    [last],
  );

  // Going back inside a tryout steps through its moves before leaving it.
  const back = useCallback(() => {
    if (tryout && tryout.moves.length > 1) setTryout(goToStep(tryout, tryout.moves.length - 1));
    else if (tryout) select(tryout.from);
    else select(current - 1);
  }, [tryout, current, select]);

  const forward = useCallback(() => {
    if (tryout) setTryout(goToStep(tryout, tryout.moves.length + 1));
    else select(current + 1);
  }, [tryout, current, select]);

  // A line that shows itself plays one move at a time.
  useEffect(() => {
    if (!tryout?.isPlaying) return;
    const step = tryout.moves.length + 1;
    const timer = setTimeout(() => setTryout(goToStep(tryout, step, true)), STEP_DELAY);
    return () => clearTimeout(timer);
  }, [tryout]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if ((event.target as HTMLElement).closest('input, select, textarea, dialog')) return;
      if (event.key === 'ArrowLeft') back();
      else if (event.key === 'ArrowRight') forward();
      else if (event.key === 'Home') select(0);
      else if (event.key === 'End') select(last);
      else if (event.key === 'f') setFlipped(value => !value);
      else return;
      event.preventDefault();
    }
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [back, forward, select, last]);

  const position = tryout && game ? tryoutPosition(game, tryout) : null;
  const ply = game?.plies[current - 1];
  const move = review?.moves[current - 1];
  const fen = position?.fen ?? ply?.fenAfter ?? game?.startFen;

  // For the threat, the engine looks at the same position with the turn passed.
  const passed = showThreat && fen ? passMove(fen) : null;
  const live = useLiveEngine(
    passed
      ? { startFen: passed, moves: [], turn: passed.split(' ')[1] as Color }
      : position && !position.isOver
        ? position
        : null,
  );
  const threat = passed ? live.result?.lines[0]?.pv[0] : undefined;

  // A sound for each step, but not for the position the page opens with.
  const san = position?.san ?? ply?.san;
  const heardFen = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (heardFen.current && fen && heardFen.current !== fen && san) playMove(san);
    heardFen.current = fen;
  }, [fen, san]);

  const note = tryout ? '' : (move?.note ?? '');
  useEffect(() => speak(note), [note, current]);
  useEffect(() => () => window.speechSynthesis?.cancel(), []);

  const spent = useMemo(() => (game ? timeSpent(game) : []), [game]);

  if (error && !game) {
    return (
      <p className="error" role="alert">
        {error}
      </p>
    );
  }
  if (!saved || !game || !fen) return <p className="loading">Opening the game…</p>;

  const shownEval = position ? (position.isOver ? position.over : passed ? undefined : live.result) : evals[current];
  const ownerIsBlack = saved.black.name.toLowerCase() === saved.owner;
  const orientation: Color = ownerIsBlack !== flipped ? 'b' : 'w';
  const bestMove = evals[current - 1]?.lines[0]?.pv[0];
  const me: Color = ownerIsBlack ? 'b' : 'w';
  const onlyMine = settings.keyMovesOf === 'me' && saved.owner !== PASTED;
  const keyMoves = review ? keyMovesOf(game, review.moves, onlyMine ? me : undefined) : [];
  const nextKeyMove = keyMoves.find(index => index + 1 > current);
  const hasMistakes = review?.moves.some(
    (item, i) => ['mistake', 'miss', 'blunder'].includes(item.label) && (saved.owner === PASTED || game.plies[i]!.color === me),
  );
  const followUp = evals[current]?.lines[0]?.pv ?? [];
  const showBest = !tryout && move !== undefined && CAN_IMPROVE.has(move.label) && bestMove !== ply?.uci;

  /** Shows an engine line on the board and plays it from the chosen move on. */
  function playLine(from: number, before: string[], line: string[], step = 1) {
    setTryout(goToStep({ from, moves: [...before, ...line] }, before.length + step, true));
    // On a phone the lines are below the board, which may be out of view.
    document.querySelector('.board-row')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  function play(uci: string) {
    if (tryout) setTryout({ from: tryout.from, moves: [...tryout.moves, uci] });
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
            label={tryout || !settings.badges ? undefined : move?.label}
            arrow={showBest && settings.arrows && !showThreat ? bestMove : undefined}
            threat={threat}
            onMove={play}
          />
        </div>
        <PlayerBar color={orientation} saved={saved} game={game} current={current} />
        <nav className="controls" aria-label="Moves">
          <button onClick={() => select(0)} aria-label="First move" disabled={current === 0 && !tryout}>
            <Icon name="first" />
          </button>
          <button onClick={back} aria-label="Previous move" disabled={current === 0 && !tryout}>
            <Icon name="previous" />
          </button>
          <button onClick={forward} aria-label="Next move" disabled={tryout ? !tryout.upcoming?.length : current === last}>
            <Icon name="next" />
          </button>
          <button onClick={() => select(last)} aria-label="Last move" disabled={current === last && !tryout}>
            <Icon name="last" />
          </button>
          <button onClick={() => select(nextKeyMove! + 1)} disabled={nextKeyMove === undefined}>
            Next key move
          </button>
          <button onClick={() => setShowThreat(!showThreat)} aria-pressed={showThreat}>
            Threat
          </button>
          <button onClick={() => setFlipped(!flipped)}>Flip</button>
        </nav>
      </section>

      <section className="moves-side" aria-label="Moves and analysis">
        <div className="coach" aria-live="polite">
          {tryout && position ? (
            <>
              <h2>Another line</h2>
              <p>
                <LineMoves
                  fen={position.fenBefore}
                  line={[...tryout.moves, ...(tryout.upcoming ?? [])]}
                  current={tryout.moves.length}
                  onPick={step => setTryout(goToStep(tryout, step))}
                />
              </p>
              <div className="coach-buttons">
                {!!tryout.upcoming?.length && (
                  <button onClick={() => setTryout({ ...tryout, isPlaying: !tryout.isPlaying })}>
                    {tryout.isPlaying ? 'Pause' : 'Play the rest'}
                  </button>
                )}
                <button onClick={() => select(tryout.from)}>Back to the game</button>
              </div>
              {live.error && <p className="error">{live.error}</p>}
            </>
          ) : move && ply ? (
            <>
              <h2>
                <Badge label={move.label} />
                {numberMoves([ply.san], ply.moveNumber, ply.color === 'w')} <span>{LABELS[move.label].name}</span>
                {spent[current - 1] !== undefined && <small>{formatSeconds(spent[current - 1]!)}</small>}
              </h2>
              <p>{move.note}</p>
              <div className="coach-buttons">
                {showBest && bestMove && (
                  <button
                    onClick={() => playLine(current - 1, [], evals[current - 1]!.lines[0]!.pv)}
                  >
                    Show the best move
                  </button>
                )}
                {move.label !== 'book' && followUp.length > 0 && (
                  <button onClick={() => playLine(current, [], followUp)}>
                    Show what follows
                  </button>
                )}
              </div>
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
              {nextKeyMove !== undefined && (
                <button className="primary" onClick={() => select(nextKeyMove + 1)}>
                  Go to the first key move
                </button>
              )}
            </>
          ) : (
            <>
              <h2>Analysing the game</h2>
              <progress value={progress} aria-label="Analysis" />
              <p>{Math.round(progress * 100)}% done. Keep this tab open.</p>
            </>
          )}
        </div>
        {showThreat ? (
          <p className="engine-lines threat">
            {passed
              ? threat
                ? `Threat: ${numberMoves(toSan(passed, live.result!.lines[0]!.pv, 5), Number(passed.split(' ')[5]), passed.split(' ')[1] === 'w')}`
                : 'Looking for the threat…'
              : 'No threat to show here: the king is in check or the game is over.'}
          </p>
        ) : (
          <EngineLines
            fen={fen}
            result={shownEval}
            waiting={!!tryout && !position?.isOver}
            onPick={(line, step) => playLine(tryout?.from ?? current, tryout?.moves ?? [], line, step)}
          />
        )}
        <EvalGraph game={game} evals={evals} moves={review?.moves} current={current} onSelect={select} />
        <MoveSheet game={game} moves={review?.moves} spent={spent} current={tryout ? tryout.from : current} onSelect={select} />
      </section>

      <aside className="summary-side">
        {review ? (
          <>
            <Summary saved={saved} game={game} review={review} onSelect={select} />
            {spent.some(seconds => seconds !== undefined) && (
              <TimeGraph game={game} spent={spent} current={current} onSelect={select} />
            )}
            <div className="actions">
              {hasMistakes && (
                <a className="button primary" href={`#/puzzles/game/${encodeURIComponent(id)}`}>
                  Retry {saved.owner === PASTED ? 'the' : 'your'} mistakes
                </a>
              )}
              <button onClick={download}>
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

/** The same line with its first `step` moves on the board. */
function goToStep({ from, moves, upcoming = [] }: Tryout, step: number, isPlaying = false): Tryout {
  const line = [...moves, ...upcoming];
  return { from, moves: line.slice(0, step), upcoming: line.slice(step), isPlaying: isPlaying && step < line.length };
}

function tryoutPosition(game: Game, tryout: Tryout) {
  const startOfTry = game.plies[tryout.from]?.fenBefore ?? game.plies.at(-1)!.fenAfter;
  const chess = new Chess(startOfTry);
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
    san: sans.at(-1),
    fenBefore: startOfTry,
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

type LineMovesProps = {
  fen: string;
  line: string[];
  /** How many of the moves are on the board. */
  current?: number;
  onPick: (step: number) => void;
};

/** A line of moves where each move is a button that goes to it. */
function LineMoves({ fen, line, current, onPick }: LineMovesProps) {
  const parts = fen.split(' ');
  const offset = parts[1] === 'w' ? 0 : 1;
  return toSan(fen, line, line.length).map((san, i) => {
    const isWhite = (i + offset) % 2 === 0;
    const number = Number(parts[5]) + Math.floor((i + offset) / 2);
    return (
      <Fragment key={i}>
        {isWhite ? `${number}. ` : i === 0 ? `${number}... ` : ''}
        <button className="line-move" aria-current={i + 1 === current ? 'step' : undefined} onClick={() => onPick(i + 1)}>
          {san}
        </button>{' '}
      </Fragment>
    );
  });
}

type EngineLinesProps = {
  fen: string;
  result?: PositionEval;
  waiting: boolean;
  onPick: (line: string[], step: number) => void;
};

/** What the engine would play from the position on the board. */
function EngineLines({ fen, result, waiting, onPick }: EngineLinesProps) {
  return (
    <ol className="engine-lines" aria-label="Best moves from here">
      {[0, 1].map(index => {
        const line = result?.lines[index];
        if (!line) return <li key={index}>{index === 0 && !result && waiting ? 'Thinking…' : '\u00a0'}</li>;
        return (
          <li key={index}>
            <b>{formatScore(line.score)}</b> <LineMoves fen={fen} line={line.pv} onPick={step => onPick(line.pv, step)} />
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
          onClick={() => onPick(chosen)}
        >
          Analyse again
        </button>
      )}
    </div>
  );
}
