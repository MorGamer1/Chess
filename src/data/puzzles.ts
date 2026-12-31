import { Chess } from 'chess.js';
import { chanceFor } from '../analysis/score';
import type { Color, EngineLine, PositionEval } from '../analysis/types';
import { parseGame } from '../chess/game';
import { db, PASTED, type SavedGame } from './db';
import { savedReview } from './runReview';

export type Puzzle = {
  id: string;
  /** The position before `setup`, the opponent's move that starts the puzzle. */
  fen: string;
  setup?: string;
  /** Your moves and the opponent's answers, in turn. You play the first one. */
  solution: string[];
  rating?: number;
  themes: string[];
  /** Set for puzzles made from your own games. */
  from?: {
    gameId: string;
    ply: number;
    played: { san: string; uci: string };
    opponent: string;
    /** The engine's whole line, of which the solution is the first move. */
    best: EngineLine;
    /** The position after the move from the game. */
    after: PositionEval;
  };
  /** True when another move may be just as good, so the engine has to judge. */
  isOpen?: boolean;
};

export type Theme = { id: string; name: string; group: string; lesson: string };

/** Each theme with a short lesson about how to see it in your own games. */
export const THEMES: Theme[] = [
  { id: 'mateIn1', name: 'Mate in 1', group: 'Checkmate', lesson: 'Look at every check first. For each one ask three things: can the king move, can the piece be taken, can something step in between?' },
  { id: 'mateIn2', name: 'Mate in 2', group: 'Checkmate', lesson: 'Find the squares the king could run to, then a first move that takes them away. Sacrifices count: giving up a piece is free if mate follows.' },
  { id: 'mateIn3', name: 'Mate in 3', group: 'Checkmate', lesson: 'Follow forcing moves only: checks, captures and threats of mate. They leave the opponent few answers, so the line stays short enough to see.' },
  { id: 'backRankMate', name: 'Back rank mate', group: 'Checkmate', lesson: 'A king behind its own pawns has no way out. When a rook or queen can reach the last rank, count who guards it and how often.' },
  { id: 'smotheredMate', name: 'Smothered mate', group: 'Checkmate', lesson: 'A knight can mate a king boxed in by its own pieces. The usual trick is a queen sacrifice that forces a rook next to the king.' },
  { id: 'fork', name: 'Fork', group: 'Winning material', lesson: 'One piece attacks two targets at once. Look for knight jumps and queen checks that also hit something without a defender.' },
  { id: 'pin', name: 'Pin', group: 'Winning material', lesson: "A pinned piece can't move without exposing something bigger behind it. Attack it again, best of all with a pawn." },
  { id: 'skewer', name: 'Skewer', group: 'Winning material', lesson: 'Like a pin turned around: the valuable piece stands in front. When it moves away, you take what was behind it.' },
  { id: 'discoveredAttack', name: 'Discovered attack', group: 'Winning material', lesson: 'Move one piece and another behind it attacks. The piece that moves gets a free action, so use it for a check or a capture.' },
  { id: 'doubleCheck', name: 'Double check', group: 'Winning material', lesson: 'Two pieces give check at once, so the king has to move. Nothing can be blocked or taken, which makes it the most forcing move there is.' },
  { id: 'hangingPiece', name: 'Hanging piece', group: 'Winning material', lesson: 'Before each move, scan every enemy piece and count attackers and defenders. Fewer defenders than attackers means it can fall.' },
  { id: 'trappedPiece', name: 'Trapped piece', group: 'Winning material', lesson: 'Some pieces have no safe square left. Take away the last one before you attack, then the piece is yours.' },
  { id: 'deflection', name: 'Deflection', group: 'Deeper ideas', lesson: 'Find the piece that is holding everything together and force it away, with a capture or a check it must answer.' },
  { id: 'attraction', name: 'Attraction', group: 'Deeper ideas', lesson: 'Force a piece, often the king, onto a bad square by offering something it has to take. Then strike there.' },
  { id: 'sacrifice', name: 'Sacrifice', group: 'Deeper ideas', lesson: 'Material matters less than what you get back. Before giving a piece, name the reward: mate, a bigger piece, or an attack that cannot be stopped.' },
  { id: 'quietMove', name: 'Quiet move', group: 'Deeper ideas', lesson: 'Not every winning move is a check or capture. When the forcing moves fail, look for a calm one that makes a threat nobody can meet.' },
  { id: 'defensiveMove', name: 'Defence', group: 'Deeper ideas', lesson: 'Ask what the opponent wants to do next. The right move stops it, and ideally improves your position too.' },
  { id: 'pawnEndgame', name: 'Pawn endgames', group: 'Endgames', lesson: 'Count the moves of each pawn race, and use your king: standing opposite the other king (the opposition) decides most of these.' },
  { id: 'rookEndgame', name: 'Rook endgames', group: 'Endgames', lesson: 'Rooks belong behind passed pawns, and an active rook is often worth a pawn. Look for checks from the side.' },
  { id: 'promotion', name: 'Promotion', group: 'Endgames', lesson: "A pawn near the last rank is worth more than it looks. Clear its path or chase off the piece that stops it." },
];

type Row = [id: string, fen: string, moves: string, rating: number, themes: string];

const files = new Map<string, Promise<Puzzle[]>>();

/** The puzzles of one theme. They come from Lichess's free (CC0) collection. */
export function loadTheme(theme: string): Promise<Puzzle[]> {
  let file = files.get(theme);
  if (!file) {
    file = fetch(`${import.meta.env.BASE_URL}puzzles/${theme}.json`)
      .then(response => {
        if (!response.ok) throw new Error('The puzzles could not be loaded. Try again.');
        return response.json() as Promise<Row[]>;
      })
      .then(rows =>
        rows.map(([id, fen, moves, rating, themes]) => {
          const [setup, ...solution] = moves.split(' ');
          return { id, fen, setup, solution, rating, themes: themes.split(' ') };
        }),
      );
    file.catch(() => files.delete(theme));
    files.set(theme, file);
  }
  return file;
}

/**
 * Positions where you went wrong, as puzzles. Give a game to use only that
 * one, or a username to use all reviewed games of that player.
 */
export async function mistakePuzzles(source: { game: SavedGame } | { owner: string }): Promise<Puzzle[]> {
  let games: SavedGame[];
  if ('game' in source) games = [source.game];
  else {
    const reviewed = await db.reviewedIds();
    games = (await db.gamesOf(source.owner)).filter(game => reviewed.has(game.id));
  }

  const puzzles: Puzzle[] = [];
  for (const saved of games) {
    const game = parseGame(saved.pgn);
    const review = await savedReview(saved.id, game);
    if (!review) continue;
    // In a pasted game nobody is "you", so both players' mistakes count.
    const side: Color | null =
      saved.owner === PASTED ? null : saved.white.name.toLowerCase() === saved.owner ? 'w' : 'b';

    review.moves.forEach((move, i) => {
      const ply = game.plies[i]!;
      if ((side && ply.color !== side) || !['mistake', 'miss', 'blunder'].includes(move.label)) return;
      const [best, second] = review.evals[i]!.lines;
      if (!best?.pv[0]) return;
      const gap = second ? chanceFor(ply.color, best.score) - chanceFor(ply.color, second.score) : 1;
      const previous = game.plies[i - 1];
      puzzles.push({
        id: `${saved.id}/${i}`,
        fen: previous?.fenBefore ?? ply.fenBefore,
        setup: previous?.uci,
        solution: [best.pv[0]],
        themes: [],
        isOpen: gap < 0.05,
        from: {
          gameId: saved.id,
          ply: i + 1,
          played: { san: ply.san, uci: ply.uci },
          opponent: ply.color === 'w' ? saved.black.name : saved.white.name,
          best,
          after: review.evals[i + 1]!,
        },
      });
    });
  }
  return puzzles;
}

export type TryResult = 'right' | 'wrong' | 'ask-engine';

/** Judges a move. Any checkmate is right, even if the solution has another. */
export function checkMove(puzzle: Puzzle, step: number, fen: string, uci: string): TryResult {
  if (uci === puzzle.solution[step]) return 'right';
  const chess = new Chess(fen);
  chess.move(uci);
  if (chess.isCheckmate()) return 'right';
  return puzzle.isOpen ? 'ask-engine' : 'wrong';
}

/** Your new puzzle level after a try, like the ratings used in games. */
export function nextLevel(level: number, puzzleRating: number, isSolved: boolean): number {
  const expected = 1 / (1 + 10 ** ((puzzleRating - level) / 400));
  return Math.round(Math.min(2800, Math.max(400, level + 32 * ((isSolved ? 1 : 0) - expected))));
}

/** A random puzzle close to your level that you haven't done yet. */
export function pickPuzzle(puzzles: Puzzle[], level: number, isDone: (id: string) => boolean): Puzzle | undefined {
  const fresh = puzzles.filter(puzzle => !isDone(puzzle.id));
  const byDistance = [...(fresh.length ? fresh : puzzles)].sort(
    (a, b) => Math.abs((a.rating ?? level) - level) - Math.abs((b.rating ?? level) - level),
  );
  return byDistance[Math.floor(Math.random() * Math.min(12, byDistance.length))];
}
