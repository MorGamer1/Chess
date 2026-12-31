import { formatSeconds } from '../analysis/clock';
import type { Game } from '../analysis/types';

type TimeGraphProps = {
  game: Game;
  spent: (number | undefined)[];
  current: number;
  onSelect: (index: number) => void;
};

/** Thinking time per move: White's bars go up, Black's go down. */
export function TimeGraph({ game, spent, current, onSelect }: TimeGraphProps) {
  const longest = Math.max(1, ...spent.map(seconds => seconds ?? 0));
  return (
    <figure className="time-graph">
      <figcaption>
        Time per move <small>White above, Black below. Longest {formatSeconds(longest)}.</small>
      </figcaption>
      <div className="bars">
        {spent.map((seconds, i) => {
          const ply = game.plies[i]!;
          const text = `${ply.moveNumber}${ply.color === 'w' ? '.' : '...'} ${ply.san}: ${formatSeconds(seconds ?? 0)}`;
          return (
            <button
              key={i}
              tabIndex={-1}
              className={`${ply.color} ${current === i + 1 ? 'current' : ''}`}
              title={text}
              aria-label={text}
              onClick={() => onSelect(i + 1)}
            >
              <i style={{ height: `${((seconds ?? 0) / longest) * 50}%` }} />
            </button>
          );
        })}
      </div>
    </figure>
  );
}
