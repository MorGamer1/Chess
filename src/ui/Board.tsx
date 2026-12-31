import { Chessground } from '@lichess-org/chessground';
import type { Api } from '@lichess-org/chessground/api';
import type { DrawShape } from '@lichess-org/chessground/draw';
import type { Key } from '@lichess-org/chessground/types';
import { Chess } from 'chess.js';
import { useEffect, useRef } from 'react';
import type { Color, Label } from '../analysis/types';
import { useSettings } from '../data/settings';
import { badgeSvg } from './Badge';

type BoardProps = {
  fen: string;
  lastMove?: string;
  label?: Label;
  /** A move like "g1f3" to point out with an arrow. */
  arrow?: string;
  /** What the opponent threatens, as a red arrow. */
  threat?: string;
  /** More arrows: yours in green and the opponent's in red. */
  marks?: { from: string; to: string; isThreat: boolean }[];
  /** A square to point at, as a hint. */
  hint?: string;
  viewOnly?: boolean;
  /** Only this side's pieces can be moved. Without it, both can, in turn. */
  player?: Color;
  /** Lets the player set up a move during the opponent's turn. It's played if it is legal by then. */
  canPremove?: boolean;
  orientation: Color;
  onMove?: (uci: string) => void;
  /** Change this number to put the pieces back after a move that wasn't accepted. */
  resets?: number;
};

const squares = (uci: string): [Key, Key] => [uci.slice(0, 2) as Key, uci.slice(2, 4) as Key];

/** Wraps Chessground, the board Lichess uses, in a React component. */
export function Board({ fen, lastMove, label, arrow, threat, marks, hint, viewOnly = false, player, canPremove = false, orientation, onMove, resets = 0 }: BoardProps) {
  const { coordinates, dots, animation } = useSettings();
  const element = useRef<HTMLDivElement>(null);
  const board = useRef<Api | null>(null);
  const move = useRef(onMove);
  move.current = onMove;

  useEffect(() => {
    board.current = Chessground(element.current!, {
      drawable: { brushes: {
          best: { key: 'best', color: '#5fae4b', opacity: 0.9, lineWidth: 11 },
          threat: { key: 'threat', color: '#d8433f', opacity: 0.85, lineWidth: 11 },
          hint: { key: 'hint', color: '#e0a526', opacity: 1, lineWidth: 6 },
        } as never },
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
    if (threat) {
      const [orig, dest] = squares(threat);
      shapes.push({ orig, dest, brush: 'threat' });
    }
    for (const { from, to, isThreat } of marks ?? []) {
      shapes.push({ orig: from as Key, dest: to as Key, brush: isThreat ? 'threat' : 'best' });
    }
    if (hint) shapes.push({ orig: hint as Key, brush: 'hint' });
    if (lastMove && label) {
      // The badge sits on the top right corner of the square.
      const html = `<g transform="translate(62 -8) scale(1.900)">${badgeSvg(label)}</g>`;
      shapes.push({ orig: squares(lastMove)[1], customSvg: { html } });
    }

    board.current!.set({
      fen,
      viewOnly,
      animation: { enabled: animation && !matchMedia('(prefers-reduced-motion: reduce)').matches, duration: 180 },
      orientation: orientation === 'w' ? 'white' : 'black',
      turnColor: turn,
      check: chess.inCheck(),
      lastMove: lastMove ? squares(lastMove) : undefined,
      highlight: {
        custom: new Map(lastMove && label ? squares(lastMove).map(square => [square, `mark ${label}`]) : []),
      },
      movable: {
        free: false,
        color: player ? (player === 'w' ? 'white' : 'black') : turn,
        dests,
        showDests: dots,
        events: {
          after: (from, to) => {
            const played = legal.find(item => item.from === from && item.to === to); // promotes to a queen first
            const queen = legal.find(item => item.from === from && item.to === to && item.promotion === 'q');
            const chosen = queen ?? played;
            if (chosen) move.current?.(chosen.lan);
          },
        },
      },
      premovable: { enabled: canPremove, showDests: dots },
      drawable: { autoShapes: shapes },
    });
    if (player === chess.turn()) board.current!.playPremove();
    else if (!canPremove) board.current!.cancelPremove();
    // The marks are a new list each time, so their text is compared instead.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fen, lastMove, label, arrow, threat, JSON.stringify(marks), hint, viewOnly, player, canPremove, orientation, resets, dots, animation]);

  return <div className={coordinates && !viewOnly ? 'board' : 'board no-coordinates'} ref={element} />;
}
