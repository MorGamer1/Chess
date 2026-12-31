/** How far the engine looks ahead, in moves of one player. */
export const DEPTHS = [
  { value: 12, name: 'Quick' },
  { value: 15, name: 'Standard' },
  { value: 18, name: 'Deep' },
  { value: 21, name: 'Maximum' },
] as const;
