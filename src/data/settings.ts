import { useSyncExternalStore } from 'react';

export const DEPTHS = [
  { value: 12, name: 'Quick' },
  { value: 15, name: 'Standard' },
  { value: 18, name: 'Deep' },
  { value: 21, name: 'Maximum' },
] as const;

export type Settings = {
  username: string;
  depth: number;
  sound: boolean;
  voice: boolean;
  arrows: boolean;
  badges: boolean;
  /** Names from src/ui/look.ts. */
  board: string;
  pieces: string;
  coordinates: boolean;
  /** Dots on the squares a picked-up piece can go to. */
  dots: boolean;
  animation: boolean;
  /** Whose key moves to stop at. */
  keyMovesOf: 'me' | 'both';
};

const DEFAULTS: Settings = {
  username: '',
  depth: 15,
  sound: true,
  voice: false,
  arrows: true,
  badges: true,
  board: 'blue',
  pieces: 'classic',
  coordinates: true,
  dots: true,
  animation: true,
  keyMovesOf: 'both',
};

/** Small choices that are remembered between visits. */
function load(): Settings {
  try {
    const saved = JSON.parse(localStorage.getItem('settings') ?? '{}');
    // Version 0.1 kept these two on their own.
    const old = {
      ...(localStorage.getItem('username') && { username: localStorage.getItem('username')! }),
      ...(localStorage.getItem('depth') && { depth: Number(localStorage.getItem('depth')) }),
    };
    const merged = { ...DEFAULTS, ...old, ...saved };
    if (!DEPTHS.some(depth => depth.value === merged.depth)) merged.depth = DEFAULTS.depth;
    return merged;
  } catch {
    return DEFAULTS; // storage can be switched off in the browser
  }
}

let current = load();
const listeners = new Set<() => void>();

export const getSettings = () => current;

export function changeSettings(changes: Partial<Settings>) {
  current = { ...current, ...changes };
  try {
    localStorage.setItem('settings', JSON.stringify(current));
  } catch {
    // Not remembering a setting is fine.
  }
  listeners.forEach(listener => listener());
}

/** The settings inside a component, which updates when they change. */
export function useSettings() {
  return useSyncExternalStore(listener => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }, getSettings);
}

/** Leaves one processor core free, so the computer stays responsive. */
export function engineCount() {
  return Math.min(6, Math.max(1, (navigator.hardwareConcurrency || 2) - 1));
}
