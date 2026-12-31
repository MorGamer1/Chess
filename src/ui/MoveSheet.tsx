import { useEffect, useRef } from 'react';
import { formatSeconds } from '../analysis/clock';
import type { Game, Ply, ReviewedMove } from '../analysis/types';
import { Badge } from './Badge';

type MoveSheetProps = {
  game: Game;
  moves?: ReviewedMove[];
  spent: (number | undefined)[];
  current: number;
  onSelect: (index: number) => void;
};

/** The moves, laid out like the score sheet players fill in at a tournament. */
export function MoveSheet({ game, moves, spent, current, onSelect }: MoveSheetProps) {
  const sheet = useRef<HTMLDivElement>(null);

  // Keep the current move in view by scrolling the sheet, never the page.
  useEffect(() => {
    const box = sheet.current;
    const cell = box?.querySelector<HTMLElement>('[aria-current]');
    if (!box) return;
    if (!cell) box.scrollTop = 0;
    else if (cell.offsetTop < box.scrollTop + 40) box.scrollTop = cell.offsetTop - 40;
    else if (cell.offsetTop + cell.offsetHeight > box.scrollTop + box.clientHeight - 40) {
      box.scrollTop = cell.offsetTop + cell.offsetHeight - box.clientHeight + 40;
    }
  }, [current]);

  const rows: { number: number; w?: number; b?: number }[] = [];
  game.plies.forEach((ply: Ply, i) => {
    if (ply.color === 'w' || rows.length === 0) rows.push({ number: ply.moveNumber });
    rows.at(-1)![ply.color] = i;
  });

  const cell = (index: number | undefined) => {
    if (index === undefined) return <span className="blank" />;
    const move = moves?.[index];
    return (
      <button
        className={move ? `move ${move.label}` : 'move'}
        aria-current={current === index + 1 ? 'step' : undefined}
        onClick={() => onSelect(index + 1)}
      >
        {game.plies[index]!.san}
        {spent[index] !== undefined && <small>{formatSeconds(spent[index])}</small>}
        {move && <Badge label={move.label} />}
      </button>
    );
  };

  return (
    <div className="sheet" ref={sheet}>
      {rows.map(row => (
        <div className="row" key={row.number}>
          <span className="number">{row.number}</span>
          {cell(row.w)}
          {cell(row.b)}
        </div>
      ))}
    </div>
  );
}
