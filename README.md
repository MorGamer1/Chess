# Chess Review

Free game review for your Chess.com games. Type a username, pick a finished game, and Stockfish labels every move: brilliant, great, tricky, miss, blunder and so on.

- **Games:** downloaded from Chess.com's public API and kept in your browser. You can also paste a PGN.
- **Review:** accuracy for both players, an evaluation graph, a label and a short note for each move, and the engine's best lines.
- **Coach:** what a move wins, loses or attacks, how the line continues, what the opponent threatens, and a button that jumps to the next key move. It can read its notes aloud.
- **Per game:** accuracy by phase, time spent on each move, and a rough rating you played like.
- **Stats:** which stage of the game costs you the most points, which ideas you miss or allow (forks, pins, mates, free pieces), accuracy over time, by colour, time control and time left, plus your openings and brilliant moves.
- **Your board:** 10 boards and 12 piece sets, in Settings.
- **Puzzles:** retry your own mistakes, or practise 20 themes from Lichess's collection, each with a short lesson. They follow your level. "Why is it good?" explains the move and plays the line, your own move and the threat on the board. You can premove while the opponent answers.
- **Lines:** click any move in an engine line to play the line on the board from there.
- **Try your own ideas:** move a piece in any position and Stockfish answers live. Pawns promote to a queen.
- **Export:** download the game as PGN with evaluations, labels and better lines.

Keys: `←` `→` step through the moves, `Home` `End` jump, `F` flips the board.

## Run it on a server (Docker or Portainer)

Use `docker-compose.yml` as a stack, then open `http://SERVER-IP:8086`. To publish a new image, open Actions on GitHub, choose "Test and publish" and press "Run workflow". If Portainer isn't allowed to download it, open the package's settings on GitHub and make it public, or give Portainer a GitHub token that can read packages.

Stockfish runs in the browser, so the server does very little. It serves the page, passes two kinds of requests on to Chess.com, and can keep a database. There is no login, so don't open the port to the internet without one in front.

Games and reviews live in the browser you used.

### Save your analyses on the server

Set `SAVE_GAMES_OF` to your Chess.com username (or several, with commas) and the analyses of those players are also saved on the server, in one SQLite file in the `chess-data` volume. Every device then shows them, and analyses you already have in a browser are sent the next time you open the app there. The games of all other players are never saved on the server.

There are no accounts, so anyone who can open the app can look up a saved player. The server gets each game from Chess.com itself and checks that an analysis fits it, but it can't tell who made the analysis. Puzzle results and settings stay in the browser.

## Work on the code

You need Node.js 22 or newer.

```bash
npm install
npm run dev     # opens a local copy that updates as you edit
npm test        # checks the rules, some of them with the real Stockfish
```

| Folder | What is in it |
| --- | --- |
| `src/chess` | Reading PGN, opening names, counting material |
| `src/engine` | Talking to Stockfish, sharing a game between several engines |
| `src/analysis` | Turning engine scores into labels, notes and accuracy |
| `src/data` | Chess.com downloads, puzzles, stats, settings and browser storage |
| `src/ui` | The React interface |
| `server` | The web server: files, Chess.com requests and the database |

## How moves are labelled

The rules are in [`src/analysis/classify.ts`](src/analysis/classify.ts). They follow [what Chess.com publishes](https://support.chess.com/en/articles/8572705). Its exact formula is private, so expect small differences.

Scores become a chance of scoring from 0 to 1. What a move gives away decides the basic label:

| Label | Gives away |
| --- | --- |
| Best | nothing, it is the engine's first choice |
| Excellent | up to 0.02 |
| Good | up to 0.05 |
| Inaccuracy | up to 0.10 |
| Mistake | up to 0.20 |
| Blunder | more |

Special labels:

- **Brilliant:** offers a piece (or a rook for a minor piece), is the best move or very close, and the game wasn't easily won without it.
- **Great:** the only move that keeps a level game level, or a winning one winning.
- **Tricky:** slightly inferior, but only one answer works and it isn't the obvious one.
- **Miss:** the opponent went wrong and this move lets them off.
- **Book** and **Forced:** a known opening move, and the only legal move.

Brilliant, great and tricky are a little more generous below a rating of 1400. If you change a rule, raise `REVIEW_VERSION` in `review.ts` and saved games are labelled again without another engine run.

Accuracy uses the [formula Lichess publishes](https://lichess.org/page/accuracy), so it differs from the number on Chess.com.

"Played like" was measured on 41 blitz and rapid games. One game says little, so your real rating counts for half.

## Fair play

Only finished games can be reviewed. Using an engine during a game breaks Chess.com's rules.

## Licence and credits

GPL v3 (see [LICENSE](LICENSE)), as required by [Stockfish](https://stockfishchess.org) and [Chessground](https://github.com/lichess-org/chessground). The browser engine is [Stockfish.js](https://github.com/nmrugg/stockfish.js). Opening names come from [lichess-org/chess-openings](https://github.com/lichess-org/chess-openings) (public domain). Puzzles come from the [Lichess puzzle database](https://database.lichess.org/#puzzles) (CC0), rebuilt with `scripts/update-puzzles.mjs`. Boards and piece sets come from Lichess, see [CREDITS.md](public/pieces/CREDITS.md). The move sounds are Lichess's standard set. Its files say these aren't free to copy, so they are not in this repository: your browser gets them from Lichess's GitHub repository. If you share the app publicly, share its source code too.
