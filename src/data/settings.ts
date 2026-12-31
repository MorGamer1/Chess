/** Small choices that are remembered between visits. */
export const DEPTHS = [
  { value: 12, name: 'Quick' },
  { value: 15, name: 'Standard' },
  { value: 18, name: 'Deep' },
] as const;

function read(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null; // storage can be switched off in the browser
  }
}

function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Not remembering a setting is fine.
  }
}

export const settings = {
  get username() {
    return read('username') ?? '';
  },
  set username(value: string) {
    write('username', value);
  },
  get depth() {
    const saved = Number(read('depth'));
    return DEPTHS.some(depth => depth.value === saved) ? saved : 15;
  },
  set depth(value: number) {
    write('depth', String(value));
  },
};

/** Leaves one processor core free, so the computer stays responsive. */
export function engineCount() {
  return Math.min(6, Math.max(1, (navigator.hardwareConcurrency || 2) - 1));
}
