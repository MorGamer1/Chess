export type Color = 'w' | 'b';

/** A score is always seen from White's side: positive means White is better. */
export type Score =
  | { kind: 'cp'; value: number } // centipawns, 100 = one pawn
  | { kind: 'mate'; value: number } // mate in N, negative when Black mates
  | { kind: 'over'; value: 1 | 0 | -1 }; // game finished: White won, draw, Black won

/** One line the engine considered: its score and the moves (like "e2e4"). */
export type EngineLine = { score: Score; pv: string[] };

export type PositionEval = {
  depth: number;
  /** Best line first. Empty when the game is over in this position. */
  lines: EngineLine[];
  score: Score;
};

export type Ply = {
  color: Color;
  moveNumber: number;
  san: string;
  uci: string;
  fenBefore: string;
  fenAfter: string;
  /** Seconds left on the player's clock after the move, when the PGN has it. */
  clock?: number;
};

export type Game = {
  headers: Record<string, string>;
  startFen: string;
  plies: Ply[];
  /** Set when the last position ended the game on the board. */
  finalScore?: Score;
};

export type Label =
  | 'brilliant'
  | 'great'
  | 'best'
  | 'excellent'
  | 'good'
  | 'book'
  | 'forced'
  | 'tricky'
  | 'inaccuracy'
  | 'mistake'
  | 'miss'
  | 'blunder';

export type ReviewedMove = {
  label: Label;
  /** Chance of scoring given away by the move, from 0 to 1. */
  loss: number;
  accuracy: number;
  note: string;
};

export type Review = {
  /** Raised when the rules change, so old reviews can be labelled again. */
  version: number;
  depth: number;
  evals: PositionEval[]; // one per position, so one more than the moves
  moves: ReviewedMove[];
  accuracy: Record<Color, number | null>;
  opening: string | null;
};
