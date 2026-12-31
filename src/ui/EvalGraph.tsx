import { LABELS } from '../analysis/labels';
import { formatScore, whiteChance } from '../analysis/score';
import type { Game, PositionEval, ReviewedMove } from '../analysis/types';

type EvalGraphProps = {
  game: Game;
  evals: (PositionEval | undefined)[];
  moves?: ReviewedMove[];
  current: number;
  onSelect: (index: number) => void;
};

const WIDTH = 600;
const HEIGHT = 120;
const NOTABLE = new Set(['brilliant', 'great', 'tricky', 'mistake', 'miss', 'blunder']);

/** White's chances through the game: the light area grows when White is better. */
export function EvalGraph({ game, evals, moves, current, onSelect }: EvalGraphProps) {
  const last = game.plies.length;
  const x = (index: number) => (index / last) * WIDTH;
  const y = (item: PositionEval) => HEIGHT - whiteChance(item.score) * HEIGHT;

  // While the engine is working, draw only up to the first position it hasn't done.
  const known: { index: number; y: number }[] = [];
  for (let index = 0; index <= last; index++) {
    const item = evals[index];
    if (!item) break;
    known.push({ index, y: y(item) });
  }
  const line = known.map(point => `L${x(point.index).toFixed(1)} ${point.y.toFixed(1)}`).join('');
  const area = known.length
    ? `M${x(known[0]!.index).toFixed(1)} ${HEIGHT}${line}L${x(known.at(-1)!.index).toFixed(1)} ${HEIGHT}Z`
    : '';

  const score = evals[current]?.score;
  const ply = game.plies[current - 1];
  const position = ply ? `move ${ply.moveNumber}, ${ply.san}` : 'start';

  function pick(event: React.PointerEvent<HTMLDivElement>) {
    if (event.type === 'pointermove' && event.buttons !== 1) return;
    const box = event.currentTarget.getBoundingClientRect();
    const share = (event.clientX - box.left) / box.width;
    onSelect(Math.min(last, Math.max(0, Math.round(share * last))));
  }

  return (
    <div
      className="graph"
      role="slider"
      tabIndex={0}
      aria-label="Evaluation through the game"
      aria-valuemin={0}
      aria-valuemax={last}
      aria-valuenow={current}
      aria-valuetext={`${position}${score ? `, ${formatScore(score)}` : ''}`}
      onPointerDown={pick}
      onPointerMove={pick}
    >
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none" aria-hidden="true">
        <path d={area} className="white-area" />
        <line x1="0" x2={WIDTH} y1={HEIGHT / 2} y2={HEIGHT / 2} className="middle" />
        <line x1={x(current)} x2={x(current)} y1="0" y2={HEIGHT} className="cursor" />
      </svg>
      {moves?.map((move, i) => {
        const item = evals[i + 1];
        if (!item || !NOTABLE.has(move.label)) return null;
        return (
          <i
            key={i}
            title={`${game.plies[i]!.san}: ${LABELS[move.label].name}`}
            style={{
              left: `${((i + 1) / last) * 100}%`,
              top: `${(y(item) / HEIGHT) * 100}%`,
              background: `var(--${move.label})`,
            }}
          />
        );
      })}
    </div>
  );
}
