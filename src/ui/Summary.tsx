import { LABEL_ORDER, LABELS } from '../analysis/labels';
import { PHASES, phaseAccuracy } from '../analysis/phases';
import { playedLike } from '../analysis/playedLike';
import type { Color, Game, Label, Review } from '../analysis/types';
import type { SavedGame } from '../data/db';
import { Badge } from './Badge';

type SummaryProps = { saved: SavedGame; game: Game; review: Review; onSelect: (index: number) => void };

/** Accuracy and how many moves of each kind both players made. */
export function Summary({ saved, game, review, onSelect }: SummaryProps) {
  const indexes = (label: Label, color: Color) =>
    review.moves.flatMap((move, i) => (move.label === label && game.plies[i]!.color === color ? [i + 1] : []));

  const count = (label: Label, color: Color) => {
    const list = indexes(label, color);
    const player = color === 'w' ? 'White' : 'Black';
    if (list.length === 0) return <span className="none">0</span>;
    return (
      <button
        onClick={() => onSelect(list[0]!)}
        aria-label={`${list.length} ${LABELS[label].name} by ${player}, show the first`}
      >
        {list.length}
      </button>
    );
  };

  const phases = { w: phaseAccuracy(game, review.moves, 'w'), b: phaseAccuracy(game, review.moves, 'b') };
  const show = (value: number | null) => value?.toFixed(0) ?? '–';

  return (
    <section className="summary" aria-label="Summary">
      <div className="accuracy">
        <div>
          <span>{saved.white.name}</span>
          <strong>{review.accuracy.w?.toFixed(1) ?? '–'}</strong>
        </div>
        <span>Accuracy</span>
        <div>
          <span>{saved.black.name}</span>
          <strong>{review.accuracy.b?.toFixed(1) ?? '–'}</strong>
        </div>
      </div>
      <ul className="counts">
        <li title="A rough estimate from this game's accuracy and the player's rating">
          <strong>{playedLike(review.accuracy.w, saved.white.rating) ?? '–'}</strong>
          <span className="kind plain">Played like</span>
          <strong>{playedLike(review.accuracy.b, saved.black.rating) ?? '–'}</strong>
        </li>
        {PHASES.map(phase => (
          <li key={phase} title={`Accuracy in the ${phase}`}>
            <span>{show(phases.w[phase])}</span>
            <span className="kind plain">{phase.charAt(0).toUpperCase() + phase.slice(1)}</span>
            <span>{show(phases.b[phase])}</span>
          </li>
        ))}
        {LABEL_ORDER.map(label => (
          <li key={label} title={LABELS[label].about}>
            {count(label, 'w')}
            <span className="kind">
              <Badge label={label} /> {LABELS[label].name}
            </span>
            {count(label, 'b')}
          </li>
        ))}
      </ul>
    </section>
  );
}
