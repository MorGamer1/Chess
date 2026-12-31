const BASE = import.meta.env.BASE_URL;

type BoardLook = { id: string; name: string } & ({ light: string; dark: string } | { image: string; isDark?: boolean });

export const BOARDS: BoardLook[] = [
  { id: 'blue', name: 'Blue', light: '#d9dfeb', dark: '#6b80ad' },
  { id: 'green', name: 'Green', light: '#ebecd0', dark: '#739552' },
  { id: 'brown', name: 'Brown', light: '#f0d9b5', dark: '#b58863' },
  { id: 'slate', name: 'Slate', light: '#c4c7cd', dark: '#777c86' },
  { id: 'ice', name: 'Ice', light: '#dee3e6', dark: '#8ca2ad' },
  { id: 'purple', name: 'Purple', light: '#e7e1f2', dark: '#8a78b8' },
  { id: 'wood', name: 'Wood', image: 'wood4.jpg', isDark: true },
  { id: 'maple', name: 'Maple', image: 'maple.jpg' },
  { id: 'marble', name: 'Marble', image: 'marble.jpg', isDark: true },
  { id: 'blue-marble', name: 'Blue marble', image: 'blue-marble.jpg' },
];

/** Each set is a folder in public/pieces, with files like "wN.svg". */
export const PIECES = [
  { id: 'classic', name: 'Classic' },
  { id: 'merida', name: 'Merida' },
  { id: 'celtic', name: 'Celtic' },
  { id: 'spatial', name: 'Spatial' },
  { id: 'fantasy', name: 'Fantasy' },
  { id: 'chessnut', name: 'Chessnut' },
  { id: 'mpchess', name: 'Bold' },
  { id: 'papercut', name: 'Papercut' },
  { id: 'pirouetti', name: 'Shadow' },
  { id: 'rhosgfx', name: 'Cartoon' },
  { id: 'totoy', name: 'Modern' },
  { id: 'pixel', name: 'Pixel' },
];

/** The CSS background of a board. A preview shows only its first 2 by 2 squares. */
export function boardBackground(id: string, isPreview = false): string {
  const board = BOARDS.find(item => item.id === id) ?? BOARDS[0]!;
  if ('image' in board) return `url("${BASE}boards/${board.image}") 0 0 / ${isPreview ? '400% 400%' : 'cover'}`;
  const { light, dark } = board;
  return `conic-gradient(${dark} 25%, ${light} 0 50%, ${dark} 0 75%, ${light} 0) 0 0 / ${isPreview ? '100% 100%' : '25% 25%'}`;
}

export const pieceUrl = (set: string, piece: string) => `${BASE}pieces/${set}/${piece}.svg`;

const LETTERS = { king: 'K', queen: 'Q', rook: 'R', bishop: 'B', knight: 'N', pawn: 'P' };

/** Puts the chosen board and pieces on every board of the page. */
export function applyLook(board: string, pieces: string) {
  document.documentElement.style.setProperty('--board-background', boardBackground(board));
  const chosen = BOARDS.find(item => item.id === board);
  const isDark = chosen !== undefined && 'isDark' in chosen && chosen.isDark;
  document.documentElement.style.setProperty('--coordinates', isDark ? '#fff' : '#1b2130');
  const set = PIECES.some(item => item.id === pieces) ? pieces : 'classic';
  let sheet = document.getElementById('pieces') as HTMLStyleElement | null;
  if (!sheet) {
    sheet = document.createElement('style');
    sheet.id = 'pieces';
    document.head.append(sheet);
  }
  sheet.textContent = Object.entries(LETTERS)
    .flatMap(([role, letter]) =>
      ['white', 'black'].map(
        color => `.cg-wrap piece.${role}.${color} { background-image: url("${pieceUrl(set, color[0] + letter)}"); }`,
      ),
    )
    .join('\n');
}
