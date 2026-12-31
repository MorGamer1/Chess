import { LABELS } from '../analysis/labels';
import type { Label } from '../analysis/types';

/** The drawing inside a badge, in a 24 by 24 box. */
export function badgeSvg(label: Label): string {
  const { symbol } = LABELS[label];
  const size = symbol.length > 1 ? 13 : 15;
  return (
    `<circle cx="12" cy="12" r="12" fill="var(--${label})"/>` +
    `<text x="12" y="12.500" text-anchor="middle" dominant-baseline="central" fill="#fff" ` +
    `font-family="Archivo Variable, sans-serif" font-size="${size}" font-weight="800" ` +
    `letter-spacing="-0.500">${symbol}</text>`
  );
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
