import { Fragment } from 'react';
import { toSan } from '../analysis/explain';

type LineMovesProps = {
  fen: string;
  line: string[];
  /** How many of the moves are on the board. */
  current?: number;
  onPick: (step: number) => void;
};

/** A line of moves where each move is a button that goes to it. */
export function LineMoves({ fen, line, current, onPick }: LineMovesProps) {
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
