import { Chess } from 'chess.js';
import { useEffect, useRef, useState } from 'react';
import { describeIdea, toSan } from '../analysis/explain';
import { fenAfter, whyBad } from '../analysis/why';
import { targetsOf } from '../chess/purpose';
import { passMove } from '../chess/tactics';
import type { Color } from '../analysis/types';
import { db, type Attempt } from '../data/db';
import { checkMove, loadTheme, mistakePuzzles, nextLevel, pickPuzzle, THEMES, type Puzzle } from '../data/puzzles';
import { useSettings } from '../data/settings';
import { isNearlyBest } from '../engine/judge';
import { Board } from './Board';
import { useLiveEngine } from './useLiveEngine';
import { WhyPanel, type LineView } from './WhyPanel';
import { playCorrect, playMove, playWrong, speak } from './sound';

const LEVEL_KEY = 'puzzle-level';
const readLevel = () => Number(localStorage.getItem(LEVEL_KEY)) || 1000;

const GROUPS = [...new Set(THEMES.map(theme => theme.group))];

/** Sets: "mixed", "mistakes", "missed", "game" (with an id) or a theme. */
export function PuzzlesPage({ set, gameId }: { set: string; gameId?: string }) {
  return set ? <PuzzleSet set={set} gameId={gameId} /> : <PuzzleMenu />;
}

function PuzzleMenu() {
  const [attempts, setAttempts] = useState(new Map<string, Attempt>());
  useEffect(() => void db.attempts().then(setAttempts), []);
  const list = [...attempts.values()];
  const missed = list.filter(attempt => !attempt.solved && attempt.set !== 'mistakes').length;

  const score = (set: string) => {
    const own = list.filter(attempt => attempt.set === set);
    return own.length ? `${own.filter(attempt => attempt.solved).length} of ${own.length} solved` : 'New';
  };

  return (
    <div className="puzzle-menu">
      <h1>Puzzles</h1>
      <p className="lead">
        Your puzzle level is <strong>{readLevel()}</strong>. Each puzzle is picked close to it, and it moves with your
        results.
      </p>
      <div className="starters">
        <a href="#/puzzles/mistakes">
          <strong>Your own mistakes</strong>
          <span>Positions from your reviewed games where a better move was there.</span>
          {list.some(attempt => attempt.set === 'mistakes') && <small>{score('mistakes')}</small>}
        </a>
        <a href="#/puzzles/mixed">
          <strong>Mixed</strong>
          <span>Any theme, without telling you which. Closest to a real game.</span>
        </a>
        {missed > 0 && (
          <a href="#/puzzles/missed">
            <strong>Try the missed ones again</strong>
            <span>{missed} to repeat. A puzzle leaves this list when you solve it.</span>
          </a>
        )}
      </div>
      {GROUPS.map(group => (
        <section key={group}>
          <h2>{group}</h2>
          <ul className="themes">
            {THEMES.filter(theme => theme.group === group).map(theme => (
              <li key={theme.id}>
                <a href={`#/puzzles/${theme.id}`}>
                  <strong>{theme.name}</strong> <small>{score(theme.id)}</small>
                </a>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

async function loadSet(set: string, gameId: string | undefined, owner: string): Promise<Puzzle[]> {
  if (set === 'game') {
    const game = gameId && (await db.game(gameId));
    if (!game) throw new Error("This game isn't saved in this browser.");
    return mistakePuzzles({ game });
  }
  if (set === 'mistakes') return mistakePuzzles({ owner: owner.toLowerCase() });
  if (set === 'mixed') {
    const theme = THEMES[Math.floor(Math.random() * THEMES.length)]!;
    return loadTheme(theme.id);
  }
  if (set === 'missed') {
    const missed = [...(await db.attempts())].filter(([, attempt]) => !attempt.solved && attempt.set !== 'mistakes');
    const themes = [...new Set(missed.map(([, attempt]) => attempt.set))];
    const ids = new Set(missed.map(([id]) => id));
    const all = (await Promise.all(themes.map(loadTheme))).flat();
    return [...new Map(all.filter(puzzle => ids.has(puzzle.id)).map(puzzle => [puzzle.id, puzzle])).values()];
  }
  if (!THEMES.some(theme => theme.id === set)) throw new Error('There is no puzzle theme with this name.');
  return loadTheme(set);
}

function PuzzleSet({ set, gameId }: { set: string; gameId?: string }) {
  const { username } = useSettings();
  const [puzzle, setPuzzle] = useState<Puzzle>();
  const [error, setError] = useState('');
  const [isEmpty, setIsEmpty] = useState(false);
  const [round, setRound] = useState(0);
  const seen = useRef(new Set<string>());
  const theme = THEMES.find(item => item.id === set);
  const isOwn = set === 'mistakes' || set === 'game';

  useEffect(() => {
    let active = true;
    async function next() {
      const [puzzles, attempts] = await Promise.all([loadSet(set, gameId, username), db.attempts()]);
      if (!active) return;
      const unseen = puzzles.filter(item => !seen.current.has(item.id));
      // Go through a game in order; in the other sets, pick by level.
      const chosen =
        set === 'game'
          ? unseen[0]
          : pickPuzzle(unseen, readLevel(), id => set !== 'missed' && attempts.get(id)?.solved === true);
      if (chosen) seen.current.add(chosen.id);
      setPuzzle(chosen);
      setIsEmpty(!chosen);
    }
    next().catch(problem => active && setError((problem as Error).message));
    return () => {
      active = false;
    };
  }, [set, gameId, username, round]);

  const title = theme?.name ?? { mistakes: 'Your own mistakes', mixed: 'Mixed', missed: 'Missed puzzles', game: 'Mistakes in this game' }[set];
  return (
    <div className="puzzle-page">
      <p className="crumbs">
        <a href={set === 'game' ? `#/game/${encodeURIComponent(gameId ?? '')}` : '#/puzzles'}>
          {set === 'game' ? 'Back to the game' : 'All puzzles'}
        </a>
      </p>
      <h1>{title}</h1>
      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : isEmpty ? (
        <p>
          {seen.current.size > 0
            ? "That's all of them. Well done."
            : isOwn
              ? 'No mistakes to practise yet. Review some of your games first, from the Games page.'
              : 'Nothing here right now.'}
        </p>
      ) : puzzle ? (
        <PuzzleBoard
          key={`${puzzle.id}/${round}`}
          puzzle={puzzle}
          lesson={theme?.lesson}
          attemptSet={isOwn ? 'mistakes' : set === 'mixed' || set === 'missed' ? undefined : set}
          onNext={() => setRound(round + 1)}
        />
      ) : (
        <p>Setting up the board…</p>
      )}
    </div>
  );
}

type Status = 'playing' | 'checking' | 'wrong' | 'solved' | 'shown';

type PuzzleBoardProps = { puzzle: Puzzle; lesson?: string; attemptSet?: string; onNext: () => void };

function PuzzleBoard({ puzzle, lesson, attemptSet, onNext }: PuzzleBoardProps) {
  const [played, setPlayed] = useState<string[]>([]); // yours and the opponent's
  const [isSetUp, setIsSetUp] = useState(!puzzle.setup);
  const [status, setStatus] = useState<Status>('playing');
  const [hints, setHints] = useState(0);
  const [resets, setResets] = useState(0);
  const [error, setError] = useState('');
  const [isExplained, setIsExplained] = useState(false);
  const [view, setView] = useState<LineView | null>(null);
  const [wrongMove, setWrongMove] = useState<{ fen: string; uci: string; isAsked: boolean }>();
  const [change, setChange] = useState<{ from: number; to: number }>();
  // Only the first try counts for your level.
  const isRecorded = useRef(false);

  const chess = new Chess(puzzle.fen);
  const line = [...(isSetUp && puzzle.setup ? [puzzle.setup] : []), ...played];
  const sans = line.map(uci => chess.move(uci).san);
  const fen = chess.fen();
  const start = new Chess(puzzle.fen);
  if (puzzle.setup) start.move(puzzle.setup);
  const startFen = start.fen();
  const color: Color = start.turn();
  const step = played.length;
  const isYourTurn = isSetUp && step % 2 === 0 && step < puzzle.solution.length;
  const isFinished = status === 'solved' || status === 'shown';

  // The opponent's first move, after a moment to look at the board.
  useEffect(() => {
    if (isSetUp) return;
    const timer = setTimeout(() => setIsSetUp(true), 700);
    return () => clearTimeout(timer);
  }, [isSetUp]);

  // The opponent's answers, and the rest of the solution once it is shown.
  useEffect(() => {
    if (status === 'solved') return;
    if (!isSetUp || step >= puzzle.solution.length || step === 0) {
      if (status === 'shown' && step === 0 && isSetUp) {
        const timer = setTimeout(() => setPlayed([puzzle.solution[0]!]), 400);
        return () => clearTimeout(timer);
      }
      return;
    }
    if (step % 2 === 0 && status !== 'shown') return;
    const timer = setTimeout(() => setPlayed(list => [...list, puzzle.solution[list.length]!]), 800);
    return () => clearTimeout(timer);
  }, [isSetUp, step, status, puzzle]);

  // A line of the explanation takes the board over from the puzzle.
  useEffect(() => {
    if (!view?.isPlaying) return;
    const timer = setTimeout(() => {
      const next = view.step + 1;
      setView({ ...view, step: next, isPlaying: next < view.line.length });
    }, view.step === 0 ? 700 : 1100);
    return () => clearTimeout(timer);
  }, [view]);

  const viewSan = view && view.step > 0 ? toSan(view.fen, view.line, view.step).at(-1) : undefined;
  useEffect(() => {
    if (viewSan) playMove(viewSan);
  }, [view?.name, view?.step, viewSan]);

  // The engine looks for the threat, or for the answer to a wrong move.
  const passed = isExplained ? passMove(startFen) : null;
  const wrongFen = wrongMove?.isAsked ? fenAfter(wrongMove.fen, [wrongMove.uci]) : null;
  const searched = passed ?? wrongFen;
  const live = useLiveEngine(
    searched && !new Chess(searched).isGameOver()
      ? { startFen: searched, moves: [], turn: searched.split(' ')[1] as Color }
      : null,
    16,
  );
  const answer = live.result && live.result.depth >= 10 ? live.result : undefined;

  const lastSan = sans.at(-1);
  useEffect(() => {
    if (lastSan) playMove(lastSan);
  }, [line.length, lastSan]);

  function record(solved: boolean) {
    if (isRecorded.current) return;
    isRecorded.current = true;
    const set = attemptSet ?? THEMES.find(theme => puzzle.themes.includes(theme.id))?.id ?? 'mixed';
    db.saveAttempt(puzzle.id, { solved, at: Date.now(), set }).catch(() => {
      setError("This result couldn't be saved in the browser.");
    });
    if (puzzle.rating) {
      const from = readLevel();
      const to = nextLevel(from, puzzle.rating, solved);
      localStorage.setItem(LEVEL_KEY, String(to));
      setChange({ from, to });
    }
  }

  function accept(uci: string) {
    const next = [...played, uci];
    setPlayed(next);
    setWrongMove(undefined);
    if (next.length >= puzzle.solution.length || uci !== puzzle.solution[step]) {
      setStatus('solved');
      record(true);
      playCorrect();
    } else setStatus('playing');
  }

  function reject(uci: string) {
    setWrongMove({ fen, uci, isAsked: false });
    setStatus('wrong');
    setResets(count => count + 1);
    record(false);
    playWrong();
  }

  async function play(uci: string) {
    if (!isYourTurn || isFinished || status === 'checking') return setResets(count => count + 1);
    const result = checkMove(puzzle, step, fen, uci);
    if (result === 'right') return accept(uci);
    if (result === 'wrong') return reject(uci);
    setStatus('checking');
    try {
      if (await isNearlyBest(fen, uci)) accept(uci);
      else reject(uci);
    } catch (problem) {
      setStatus('playing');
      setResets(count => count + 1);
      setError((problem as Error).message);
    }
  }

  function showSolution() {
    record(false);
    setWrongMove(undefined);
    setStatus('shown');
  }

  const idea = isFinished ? describeIdea(startFen, puzzle.solution) : '';
  useEffect(() => speak(idea), [idea]);

  const shownFen = view ? fenAfter(view.fen, view.line.slice(0, view.step)) : fen;
  const wanted = puzzle.solution[step];
  const names = THEMES.filter(theme => puzzle.themes.includes(theme.id)).map(theme => theme.name.toLowerCase());
  const player = color === 'w' ? 'White' : 'Black';

  return (
    <div className="puzzle">
      <Board
        fen={shownFen}
        orientation={color}
        lastMove={view ? view.line[view.step - 1] : line.at(-1)}
        threat={view?.name === 'threat' && view.step === 0 ? view.line[0] : undefined}
        marks={view ? marksOf(view, color) : undefined}
        hint={hints > 0 && !isFinished && isYourTurn ? wanted?.slice(0, 2) : undefined}
        arrow={hints > 1 && !isFinished && isYourTurn ? wanted : undefined}
        player={color}
        canPremove={isSetUp && !isYourTurn && !isFinished}
        onMove={uci => void play(uci)}
        resets={resets}
      />
      <div className="puzzle-side">
        <div aria-live="polite">
          <h2 className={`verdict ${status}`}>
            {status === 'solved'
              ? 'Correct!'
              : status === 'shown'
                ? 'The solution'
                : status === 'wrong'
                  ? "That's not it. Try again."
                  : status === 'checking'
                    ? 'Checking your move…'
                    : step > 0
                      ? 'Good. Keep going.'
                      : `Find the best move for ${player}.`}
          </h2>
          {puzzle.from && !isFinished && (
            <p>
              From your game against {puzzle.from.opponent}. You played {puzzle.from.played.san}.
            </p>
          )}
          {isFinished && (
            <>
              <p className="solution-line">{toSan(startFen, puzzle.solution, 12).join(' ')}</p>
              {idea && !isExplained && <p>{idea}</p>}
              {puzzle.from && <p>In the game you played {puzzle.from.played.san}.</p>}
              {names.length > 0 && <p>Themes: {names.join(', ')}.</p>}
              {change && (
                <p>
                  Your level: {change.from} to <strong>{change.to}</strong>. This puzzle is rated {puzzle.rating}.
                </p>
              )}
            </>
          )}
          {wrongMove && status === 'wrong' && (
            <p>
              {!wrongMove.isAsked ? (
                <button onClick={() => setWrongMove({ ...wrongMove, isAsked: true })}>
                  Why not {toSan(wrongMove.fen, [wrongMove.uci], 1)[0]}?
                </button>
              ) : wrongFen && new Chess(wrongFen).isGameOver() ? (
                'The game ends in a draw after that.'
              ) : answer ? (
                whyBad(wrongMove.fen, wrongMove.uci, answer, puzzle.from?.best.score)
              ) : (
                'Looking for the answer to that move…'
              )}
            </p>
          )}
          {(error || live.error) && <p className="error">{error || live.error}</p>}
        </div>
        <div className="coach-buttons">
          {isFinished ? (
            <>
              <button className="primary" onClick={onNext}>
                Next puzzle
              </button>
              <button
                aria-expanded={isExplained}
                onClick={() => {
                  setIsExplained(!isExplained);
                  setView(null);
                }}
              >
                Why is it good?
              </button>
              {puzzle.from && <a href={`#/game/${encodeURIComponent(puzzle.from.gameId)}/${puzzle.from.ply}`}>See it in the game</a>}
            </>
          ) : (
            <>
              <button onClick={() => { record(false); setHints(hints + 1); }} disabled={hints > 1 || !isYourTurn}>
                {hints === 0 ? 'Hint: which piece' : 'Hint: which move'}
              </button>
              <button onClick={showSolution}>Show the solution</button>
            </>
          )}
        </div>
        {isExplained && (
          <WhyPanel
            fen={startFen}
            best={puzzle.from?.best ?? { pv: puzzle.solution }}
            played={puzzle.from && { uci: puzzle.from.played.uci, after: puzzle.from.after }}
            threat={passed ? answer?.lines[0] : undefined}
            view={view}
            onView={setView}
          />
        )}
        {lesson && !isExplained && (
          <aside className="lesson">
            <h3>How to spot it</h3>
            <p>{lesson}</p>
          </aside>
        )}
      </div>
    </div>
  );
}

/** Arrows from the piece that just moved to the pieces it goes after. */
function marksOf({ fen, line, step }: LineView, you: Color) {
  const move = line[step - 1];
  if (!move) return [];
  const before = fenAfter(fen, line.slice(0, step - 1));
  const isThreat = before.split(' ')[1] !== you;
  return targetsOf(before, move).map(to => ({ from: move.slice(2, 4), to, isThreat }));
}
