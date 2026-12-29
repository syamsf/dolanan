import { parseJson, type HostMsg, type ServerToHost } from '../shared/protocol.ts';
import { pack } from './online/wire.ts';

/** ms. On the public site something is heard every 2 s: after `quietMs` without it the line is dead. A room is kept a little shorter than `giveUpMs` (server/relay.ts). */
export const LINE = { quietMs: 5000, againMs: 1000, giveUpMs: 75_000 } as const;
/** Until it has its first room it is more patient: a slow computer stands still for seconds while it makes the first pictures. So long for an answer, so many tries. */
const FIRST = { ms: 12_000, tries: 4 } as const;

/** Looked at less often than this, it was the page that stood still: what has come meanwhile gets a moment to be read. */
const ASLEEP = { ms: 2500, spare: 1000 } as const;

/** Finds a line that has died without a word, as when Wi-Fi goes: a browser does not say so for minutes. To be asked about once a second or more. */
export class Quiet {
  private looked: number;
  constructor(private last: number) { this.looked = last; }
  heard(now: number): void { this.last = now; }
  over(now: number): boolean {
    if (now - this.looked > ASLEEP.ms) this.last = Math.max(this.last, now - LINE.quietMs + ASLEEP.spare);
    this.looked = now;
    return now - this.last > LINE.quietMs;
  }
}

/** What is used of a WebSocket. */
export interface Socket {
  readonly readyState: number;
  send(raw: string): void;
  close(): void;
  addEventListener(type: 'open' | 'message' | 'close', f: (e: any) => void): void;
}

/** `noServer`: at home, where the room is gone with its line; `noSite`: the public site was never reached. The others: see `refused` in ServerToHost. */
export type LineEnd = Extract<ServerToHost, { type: 'refused' }>['why'] | 'noServer' | 'noSite';

const OPEN = 1;

/**
 * The line of the page that runs the match to its server. On the public site it comes back by itself, into the same room, until the room has ended.
 * What is sent before it opens for the first time waits; what is sent while it is lost is dropped, as it would be out of date.
 */
export class HostLine {
  private ws: Socket | null = null;
  /** What was sent before the first room: it is said again on each line until there is one. */
  private queue: string[] | null = [];
  private tries = 0;
  private triedAt = 0;
  /** It has had a room. */
  private hadRoom = false;
  private over = false;
  private lostAt: number | null = null;
  private againAt = 0;
  private quiet = new Quiet(0);

  constructor(private readonly o: {
    /** This page is on the public site. */
    site: boolean;
    open(): Socket;
    /** What to say first; `back`: only the room it had. */
    hello(back: boolean): HostMsg;
    onMsg(m: ServerToHost): void;
    /** Once each time it is lost. With the next `roomCreated` it is back. */
    onLost(): void;
    onEnd(why: LineEnd): void;
    now(): number;
  }) {}

  connect(): void {
    if (this.ws || this.over) return;
    const ws = this.o.open();
    this.ws = ws;
    this.tries++;
    this.triedAt = this.o.now();
    this.quiet = new Quiet(this.triedAt);
    ws.addEventListener('open', () => {
      if (ws !== this.ws) return;
      ws.send(pack(this.o.hello(this.o.site && this.hadRoom)));
      for (const raw of this.queue ?? []) ws.send(raw);
    });
    ws.addEventListener('message', (e) => {
      if (ws !== this.ws) return; // of a line that was given up
      this.quiet.heard(this.o.now());
      const m = parseJson<ServerToHost>(String(e.data));
      if (m && typeof m === 'object') this.take(m);
    });
    ws.addEventListener('close', () => { if (ws === this.ws) this.lost(); });
  }

  private take(m: ServerToHost): void {
    if (m.type === 'beat') return;
    if (m.type === 'refused') return this.end(m.why);
    if (m.type === 'roomCreated') {
      this.hadRoom = true;
      this.queue = null;
      this.lostAt = null;
    }
    this.o.onMsg(m);
  }

  private lost(): void {
    const old = this.ws;
    this.ws = null;
    old?.close();
    if (!this.o.site) return this.end('noServer');
    if (!this.hadRoom && this.tries >= FIRST.tries) return this.end('noSite');
    this.againAt = this.o.now() + LINE.againMs;
    if (!this.hadRoom || this.lostAt !== null) return;
    this.lostAt = this.o.now();
    this.o.onLost();
  }

  private end(why: LineEnd): void {
    this.over = true;
    const old = this.ws;
    this.ws = null;
    old?.close();
    this.o.onEnd(why);
  }

  /** To be called about once a second. */
  tick(): void {
    if (this.over || !this.o.site) return;
    const now = this.o.now();
    if (this.lostAt !== null && now - this.lostAt > LINE.giveUpMs) return this.end('gone');
    if (this.ws) {
      if (this.hadRoom ? this.quiet.over(now) : now - this.triedAt > FIRST.ms) this.lost();
    } else if (now >= this.againAt) this.connect();
  }

  send(m: HostMsg): void {
    if (this.over) return;
    const raw = pack(m);
    this.queue?.push(raw);
    if (this.ws?.readyState === OPEN) this.ws.send(raw);
  }
}
