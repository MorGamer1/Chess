import type { Ref } from 'react';
import { changeSettings, DEPTHS, useSettings, type Settings } from '../data/settings';
import { playMove } from './sound';

type Switch = { key: 'sound' | 'voice' | 'arrows' | 'badges'; name: string };

const SWITCHES: Switch[] = [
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
        {SWITCHES.map(({ key, name }) => (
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
        ))}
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
