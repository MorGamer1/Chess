// Accuracy and the rating of the players who usually reach it. Measured with
// this app on 41 blitz and rapid games of players rated 100 to 2900. Strong
// players score alike, so the top of the scale is the least certain part.
const SCALE: [accuracy: number, rating: number][] = [
  [35, 100],
  [50, 300],
  [65, 600],
  [75, 900],
  [82, 1400],
  [87, 1900],
  [92, 2400],
  [98, 2900],
];

/**
 * A rough rating for one game. One game says little by itself, so when the
 * player's real rating is known, it counts for half.
 */
export function playedLike(accuracy: number | null, rating?: number): number | null {
  if (accuracy === null) return null;
  const first = SCALE[0]!;
  const last = SCALE.at(-1)!;
  let guess = accuracy <= first[0] ? first[1] : last[1];
  for (let i = 1; i < SCALE.length; i++) {
    const [low, lowRating] = SCALE[i - 1]!;
    const [high, highRating] = SCALE[i]!;
    if (accuracy > low && accuracy <= high) {
      guess = lowRating + ((accuracy - low) / (high - low)) * (highRating - lowRating);
    }
  }
  return Math.round((rating ? (guess + rating) / 2 : guess) / 50) * 50;
}
