import type { Color, EngineLine, PositionEval, Score } from '../analysis/types';

/** The few things we need from Stockfish. Tests plug in the Node build. */
export type Transport = {
  send: (command: string) => void;
  onLine: (listener: (line: string) => void) => void;
  onError?: (listener: (message: string) => void) => void;
  close: () => void;
};

export type SearchRequest = {
  startFen: string;
  moves: string[];
  /** Side to move in the position being searched. */
  turn: Color;
  depth: number;
  lines: number;
  onProgress?: (result: PositionEval) => void;
};

/** Reads one "info ..." line. Returns null for lines without a usable score. */
export function parseInfo(line: string, turn: Color) {
  if (!line.startsWith('info ') || /\b(lowerbound|upperbound)\b/.test(line)) return null;
  const depth = line.match(/ depth (\d+)/);
  const score = line.match(/ score (cp|mate) (-?\d+)/);
  const pv = line.match(/ pv (.+)$/);
  if (!depth || !score || !pv) return null;
  // Stockfish scores the side to move; we always store White's point of view.
  const value = Number(score[2]) * (turn === 'w' ? 1 : -1) + 0; // "+ 0" turns -0 into 0
  return {
    depth: Number(depth[1]),
    rank: Number(line.match(/ multipv (\d+)/)?.[1] ?? 1),
    score: { kind: score[1], value } as Score,
    pv: pv[1]!.trim().split(/\s+/),
  };
}

/** One Stockfish instance. It searches one position at a time. */
export class Engine {
  private handle: (line: string) => void = () => {};
  private fail: (error: Error) => void = () => {};
  private lines = 0;
  private broken: Error | null = null;

  private constructor(private transport: Transport) {
    transport.onLine(line => this.handle(line));
    transport.onError?.(message => {
      this.broken = new Error(message);
      this.fail(this.broken);
    });
  }

  static async start(transport: Transport): Promise<Engine> {
    const engine = new Engine(transport);
    await engine.ask('uci', 'uciok');
    transport.send('setoption name Hash value 32');
    await engine.ask('isready', 'readyok');
    return engine;
  }

  private ask(command: string, answer: string) {
    return new Promise<void>((resolve, reject) => {
      if (this.broken) return reject(this.broken);
      this.fail = reject;
      this.handle = line => {
        if (line.startsWith(answer)) resolve();
      };
      this.transport.send(command);
    });
  }

  search({ startFen, moves, turn, depth, lines, onProgress }: SearchRequest): Promise<PositionEval> {
    return new Promise((resolve, reject) => {
      if (this.broken) return reject(this.broken);
      this.fail = reject;
      const found: EngineLine[] = [];
      let reached = 0;

      const snapshot = (): PositionEval => ({
        depth: reached,
        lines: found.filter(Boolean).map(line => ({ ...line })),
        score: found[0]?.score ?? { kind: 'cp', value: 0 },
      });

      this.handle = line => {
        if (line.startsWith('bestmove')) return resolve(snapshot());
        const info = parseInfo(line, turn);
        if (!info) return;
        found[info.rank - 1] = { score: info.score, pv: info.pv };
        if (info.rank === 1) reached = info.depth;
        if (info.rank === lines) onProgress?.(snapshot());
      };

      if (lines !== this.lines) {
        this.transport.send(`setoption name MultiPV value ${lines}`);
        this.lines = lines;
      }
      const played = moves.length ? ` moves ${moves.join(' ')}` : '';
      this.transport.send(`position fen ${startFen}${played}`);
      this.transport.send(`go depth ${depth}`);
    });
  }

  /** Ends the current search early; its promise resolves with what it has. */
  stop() {
    this.transport.send('stop');
  }

  close() {
    this.fail(new Error('The engine was closed.'));
    this.transport.close();
  }
}

/** Stockfish as a Web Worker, so the page stays responsive while it thinks. */
export function browserTransport(): Transport {
  const worker = new Worker(`${import.meta.env.BASE_URL}engine/stockfish.js`);
  return {
    send: command => worker.postMessage(command),
    onLine: listener => {
      worker.onmessage = event => {
        for (const line of String(event.data).split('\n')) listener(line);
      };
    },
    onError: listener => {
      worker.onerror = () => listener('Stockfish could not start in this browser. Reload the page to try again.');
    },
    close: () => worker.terminate(),
  };
}
