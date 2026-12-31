import { Chessground } from '@lichess-org/chessground';
import type { Api } from '@lichess-org/chessground/api';
import type { DrawShape } from '@lichess-org/chessground/draw';
import type { Key } from '@lichess-org/chessground/types';
import { Chess } from 'chess.js';
import { useEffect, useRef } from 'react';
import type { Color, Label } from '../analysis/types';
import { badgeSvg } from './Badge';

type BoardProps = {
  fen: string;
  lastMove?: string;
  label?: Label;
  /** A move like "g1f3" to point out with an arrow. */
  arrow?: string;
  orientation: Color;
  onMove: (uci: string) => void;
};

const squares = (uci: string): [Key, Key] => [uci.slice(0, 2) as Key, uci.slice(2, 4) as Key];

/** Wraps Chessground, the board Lichess uses, in a React component. */
export function Board({ fen, lastMove, label, arrow, orientation, onMove }: BoardProps) {
  const element = useRef<HTMLDivElement>(null);
  const board = useRef<Api | null>(null);
  const move = useRef(onMove);
  move.current = onMove;

  useEffect(() => {
    board.current = Chessground(element.current!, {
      animation: { duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 180 },
      drawable: { brushes: { best: { key: 'best', color: '#4d8f3c', opacity: 0.85, lineWidth: 11 } } as never },
    });
    return () => board.current?.destroy();
  }, []);

  useEffect(() => {
    const chess = new Chess(fen);
    const legal = chess.moves({ verbose: true });
    const dests = new Map<Key, Key[]>();
    for (const { from, to } of legal) dests.set(from, [...(dests.get(from) ?? []), to]);
    const turn = chess.turn() === 'w' ? 'white' : 'black';

    const shapes: DrawShape[] = [];
    if (arrow) {
      const [orig, dest] = squares(arrow);
      shapes.push({ orig, dest, brush: 'best' });
    }
    if (lastMove && label) {
      // The badge sits on the top right corner of the square.
      const html = `<g transform="translate(62 -8) scale(1.900)">${badgeSvg(label)}</g>`;
      shapes.push({ orig: squares(lastMove)[1], customSvg: { html } });
    }

    board.current!.set({
      fen,
      orientation: orientation === 'w' ? 'white' : 'black',
      turnColor: turn,
      check: chess.inCheck(),
      lastMove: lastMove ? squares(lastMove) : undefined,
      highlight: {
        custom: new Map(lastMove && label ? squares(lastMove).map(square => [square, `mark ${label}`]) : []),
      },
      movable: {
        free: false,
        color: turn,
        dests,
        events: {
          after: (from, to) => {
            const played = legal.find(item => item.from === from && item.to === to); // promotes to a queen first
            const queen = legal.find(item => item.from === from && item.to === to && item.promotion === 'q');
            const chosen = queen ?? played;
            if (chosen) move.current(chosen.lan);
          },
        },
      },
      drawable: { autoShapes: shapes },
    });
  }, [fen, lastMove, label, arrow, orientation]);

  return <div className="board" ref={element} />;
}
