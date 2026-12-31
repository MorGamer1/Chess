import type { Ref } from 'react';
import { changeSettings, DEPTHS, useSettings, type Settings } from '../data/settings';
import { BOARDS, boardBackground, PIECES, pieceUrl } from './look';
import { playMove } from './sound';

type Switch = { key: 'sound' | 'voice' | 'arrows' | 'badges' | 'coordinates' | 'dots' | 'animation'; name: string };

const BOARD_SWITCHES: Switch[] = [
  { key: 'coordinates', name: 'Show the coordinates' },
  { key: 'dots', name: 'Show where a piece can go' },
  { key: 'animation', name: 'Slide the pieces' },
];

const REVIEW_SWITCHES: Switch[] = [
  { key: 'sound', name: 'Play sounds when pieces move' },
  { key: 'voice', name: 'Read the coach aloud' },
  { key: 'arrows', name: 'Show an arrow for the best move' },
  { key: 'badges', name: 'Show the move label on the board' },
];

export function SettingsDialog({ ref }: { ref: Ref<HTMLDialogElement> }) {
  const settings = useSettings();

  return (
    <dialog ref={ref} className="settings" aria-labelledby="settings-title">
      <form method="dialog">
        <h2 id="settings-title">Settings</h2>
        <fieldset>
          <legend>Board</legend>
          <div className="looks">
            {BOARDS.map(({ id, name }) => (
              <label key={id} title={name}>
                <input type="radio" name="board" checked={settings.board === id} onChange={() => changeSettings({ board: id })} />
                <span className="swatch" style={{ background: boardBackground(id, true) }} />
                {name}
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend>Pieces</legend>
          <div className="looks">
            {PIECES.map(({ id, name }) => (
              <label key={id} title={name}>
                <input type="radio" name="pieces" checked={settings.pieces === id} onChange={() => changeSettings({ pieces: id })} />
                <span className="swatch" style={{ background: boardBackground(settings.board, true) }}>
                  {['bQ', 'wK', 'wN', 'bP'].map(piece => (
                    <img key={piece} src={pieceUrl(id, piece)} alt="" loading="lazy" />
                  ))}
                </span>
                {name}
              </label>
            ))}
          </div>
        </fieldset>
        <Switches items={BOARD_SWITCHES} />
        <h3>Review</h3>
        <Switches items={REVIEW_SWITCHES} />
        <label>
          Stop at key moves of
          <select
            value={settings.keyMovesOf}
            onChange={event => changeSettings({ keyMovesOf: event.target.value as Settings['keyMovesOf'] })}
          >
            <option value="both">Both players</option>
            <option value="me">Only me</option>
          </select>
        </label>
        <label>
          Strength for new analyses
          <select value={settings.depth} onChange={event => changeSettings({ depth: Number(event.target.value) })}>
            {DEPTHS.map(({ value, name }) => (
              <option key={value} value={value}>
                {name} (depth {value})
              </option>
            ))}
          </select>
          <small>Deep and Maximum find more, but take much longer.</small>
        </label>
        <button className="primary">Done</button>
      </form>
    </dialog>
  );
}

function Switches({ items }: { items: Switch[] }) {
  const settings = useSettings();
  return items.map(({ key, name }) => (
    <label key={key} className="switch">
      <input
        type="checkbox"
        checked={settings[key]}
        onChange={event => {
          changeSettings({ [key]: event.target.checked });
          if (key === 'sound') playMove('e4');
        }}
      />
      {name}
    </label>
  ));
}
