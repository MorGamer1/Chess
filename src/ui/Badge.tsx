import { LABELS } from '../analysis/labels';
import type { Label } from '../analysis/types';

/*
 * The symbols are drawn as shapes in a 24 by 24 box, each one centred on the
 * point 12, 12. Letters from a font would sit a little too high or too low.
 */
const line = (d: string, width = 2.6) =>
  `<path d="${d}" fill="none" stroke="#fff" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;
const shape = (d: string) => `<path d="${d}" fill="#fff"/>`;

/** An exclamation mark around a vertical line at x, from y 5.5 to 18.5. */
const exclamation = (x: number) =>
  shape(`M${x - 1.7} 7a1.7 1.7 0 0 1 3.4 0l-.5 6.2a1.2 1.2 0 0 1-2.4 0z`) +
  `<circle cx="${x}" cy="16.9" r="1.6" fill="#fff"/>`;

/** A question mark of the same height. */
const question = (x: number) =>
  line(`M${x - 2.6} 8.6a2.7 2.7 0 1 1 4.3 2.2c-1 .75-1.7 1.25-1.7 2.5`, 2.4) +
  `<circle cx="${x}" cy="16.9" r="1.6" fill="#fff"/>`;

const SYMBOLS: Record<Label, string> = {
  brilliant: exclamation(9.3) + exclamation(14.7),
  great: exclamation(12),
  best: shape('M12 4.6l2.2 4.75 5.2.63-3.84 3.56 1.01 5.13L12 16.13l-4.57 2.54 1.01-5.13L4.6 9.98l5.2-.63z'),
  excellent: shape(
    'M5.2 11.2h2.3v7H5.2zM8.7 17.3v-5.7c0-.4.13-.76.38-1.06l3.3-4.3c.5-.65 1.72-.3 1.72.62 0 1-.3 2.04-.66 2.94h3.96c.9 0 1.57.86 1.34 1.73l-1.44 5.5c-.16.62-.72 1.05-1.36 1.05H10.3c-.9 0-1.6-.35-1.6-.78z',
  ),
  good: line('M7.2 12.3l3.3 3.3 6.3-7.2', 2.8),
  book: shape(
    'M11.3 8.2C9.7 7.1 7.6 6.7 5.2 6.9v9.6c2.4-.2 4.5.2 6.1 1.3zM12.7 8.2c1.6-1.1 3.7-1.5 6.1-1.3v9.6c-2.4-.2-4.5.2-6.1 1.3z',
  ),
  forced: line('M6.5 12h11M13 7.5l4.5 4.5-4.5 4.5'),
  tricky: exclamation(8) + question(14.9),
  inaccuracy: question(8.9) + exclamation(16),
  mistake: question(12),
  miss: line('M8 8l8 8M16 8l-8 8', 2.8),
  // Two question marks are too wide for the circle, so they are a little smaller.
  blunder: `<g transform="translate(1.8 1.8) scale(0.85)">${question(7.9)}${question(16.1)}</g>`,
};

/** The drawing of a badge, in a 24 by 24 box. */
export function badgeSvg(label: Label): string {
  return `<circle cx="12" cy="12" r="12" fill="var(--${label})"/>${SYMBOLS[label]}`;
}

export function Badge({ label }: { label: Label }) {
  return (
    <svg
      className="badge"
      viewBox="0 0 24 24"
      role="img"
      aria-label={LABELS[label].name}
      dangerouslySetInnerHTML={{ __html: badgeSvg(label) }}
    />
  );
}
