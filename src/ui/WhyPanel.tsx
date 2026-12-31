import { toSan } from '../analysis/explain';
import { formatScore } from '../analysis/score';
import type { EngineLine, PositionEval, Score } from '../analysis/types';
import { describeThreat, isStopped, whyBad, whyGood } from '../analysis/why';
import { passMove } from '../chess/tactics';
import { LineMoves } from './LineMoves';

/** A line on the board, with the first `step` moves played. */
export type LineView = { name: 'best' | 'played' | 'threat'; fen: string; line: string[]; step: number; isPlaying: boolean };

type WhyPanelProps = {
  fen: string;
  best: { pv: string[]; score?: Score };
  /** The move from your game, and what the engine thinks of it. */
  played?: { uci: string; after: PositionEval };
  /** What the opponent would do if you passed; undefined while the engine looks. */
  threat?: EngineLine;
  view: LineView | null;
  onView: (view: LineView | null) => void;
};

/** Longer lines are guesses by the engine and hard to follow. */
const LONGEST = 11;

/** Explains a puzzle: why the move is good, what your move allowed and what was threatened. */
export function WhyPanel({ fen, best, played, threat, view, onView }: WhyPanelProps) {
  const line = best.pv.slice(0, LONGEST);
  const [san] = toSan(fen, line, 1);
  const passed = passMove(fen);
  const threatText = passed && threat ? describeThreat(passed, threat) : '';
  const isThreatStopped = threatText !== '' && isStopped(fen, line, threat!.pv);
  const playedLine = played ? [played.uci, ...(played.after.lines[0]?.pv ?? [])].slice(0, LONGEST) : [];
  const playedSan = toSan(fen, playedLine, 1)[0];

  return (
    <div className="why">
      <section>
        <h3>Why {san}</h3>
        <ul>
          {whyGood(fen, line, best.score, isThreatStopped ? threatText : '').map(reason => (
            <li key={reason}>{reason}</li>
          ))}
        </ul>
        <Line name="best" fen={fen} line={line} score={best.score} view={view} onView={onView} />
      </section>
      {played && (
        <section>
          <h3>What was wrong with {playedSan}</h3>
          <p>{whyBad(fen, played.uci, played.after, best.score)}</p>
          <Line name="played" fen={fen} line={playedLine} score={played.after.score} view={view} onView={onView} />
        </section>
      )}
      <section>
        <h3>The threat before your move</h3>
        {!passed ? (
          <p>The king is in check, so that comes first.</p>
        ) : !threat ? (
          <p>Looking…</p>
        ) : !threatText ? (
          <p>The opponent had no direct threat, so you were free to follow your own plan.</p>
        ) : (
          <>
            <p>
              {threatText} {isThreatStopped && `${san} stops it.`}
            </p>
            <Line name="threat" fen={passed} line={threat.pv.slice(0, 5)} view={view} onView={onView} />
          </>
        )}
      </section>
      {view && <button onClick={() => onView(null)}>Back to the puzzle</button>}
    </div>
  );
}

type LineProps = {
  name: LineView['name'];
  fen: string;
  line: string[];
  score?: Score;
  view: LineView | null;
  onView: (view: LineView) => void;
};

function Line({ name, fen, line, score, view, onView }: LineProps) {
  const active = view?.name === name ? view : null;
  const isAtEnd = active?.step === line.length;
  return (
    <div className="why-line">
      <p>
        {score && <b>{formatScore(score)}</b>}{' '}
        <LineMoves
          fen={fen}
          line={line}
          current={active?.step}
          onPick={step => onView({ name, fen, line, step, isPlaying: false })}
        />
      </p>
      <button
        onClick={() =>
          onView({ name, fen, line, step: active && !isAtEnd ? active.step : 0, isPlaying: !active?.isPlaying })
        }
      >
        {active?.isPlaying ? 'Pause' : 'Show on the board'}
      </button>
    </div>
  );
}
