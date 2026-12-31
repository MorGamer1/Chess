const PATHS = {
  first: 'M6 5h2.6v14H6zM19 5v14L9.4 12z',
  previous: 'M17 5v14L7 12z',
  next: 'M7 5v14l10-7z',
  last: 'M15.4 5H18v14h-2.6zM5 5v14l9.6-7z',
};

/** The arrows under the board, drawn so that they sit in the middle of their button. */
export function Icon({ name }: { name: keyof typeof PATHS }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d={PATHS[name]} fill="currentColor" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
    </svg>
  );
}
