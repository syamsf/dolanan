import type { Direct, LineWay } from '../shared/protocol.ts';

/** One line that this page has offered, as the browser has it (rtc.ts). */
export interface Rtc {
  /** What the other end needs to know to answer. */
  offer(): Promise<string>;
  answer(sdp: string): Promise<void>;
  send(raw: string | ArrayBuffer): void;
  close(): void;
}
/** `packed`: something came that is no text; without it that is not taken. `way`: how it goes, once that is known and when it changes. */
export interface RtcEvents { open(): void; message(raw: string): void; packed?(data: ArrayBuffer): void; way?(w: LineWay): void; closed(): void }

/** All times in ms. A line lives as long as something was heard on it so lately. */
export const ALIVE = 1500;
/** The other end is asked for a sign so often, if it does not speak by itself. */
const ASK = 400;
/** One that is silent for so long, or does not come up, is given up; and offered again after these waits. */
const GIVE_UP = 8000;
/** So long without a picture, and the page was hidden or stood still: nobody was asked for a sign, so the silence says nothing. */
const ASLEEP = 2000;
const AGAIN = [5000, 15_000, 30_000, 60_000] as const;
/** One that has lived this long was a good one: the waits begin anew. */
const GOOD = 30_000;
/** As for the server: no message is longer. A sword says 100 a second. */
const MAX_RAW = 4096;
const MAX_A_SECOND = 500;

interface End {
  line: Rtc | null;
  /** Which try this is, for the answer to it. */
  id: number;
  answered: boolean;
  open: boolean;
  way: LineWay | null;
  began: number;
  heardAt: number;
  askedAt: number;
  /** How many tries in a row came to nothing, and when the next one is due; null: none. */
  failed: number;
  next: number | null;
  second: number;
  count: number;
}

/** Direct lines from the page of a match to phones or to other screens. Each is only ever a help: the server's line stays, and does all it did. */
export class Lines {
  private readonly ends = new Map<string, End>();
  private ids = 0;
  private tickedAt = -Infinity;
  /** Since when the page is looked at. */
  private awake = -Infinity;

  constructor(private readonly o: {
    /** Throws where the browser has no such lines. */
    open(on: RtcEvents, id: string): Rtc;
    /** Sends it to the other end by the server. */
    offer(id: string, m: Direct): void;
    /** False when it was nothing that the other end would say. */
    take(id: string, raw: string): boolean;
    /** The words that ask it for a sign; none for one that speaks by itself. */
    ask?(id: string, now: number): string;
  }) {}

  /** It is there, for the first time or again. */
  joined(id: string, now: number): void {
    this.left(id);
    const p: End = { line: null, id: 0, answered: false, open: false, way: null, began: now, heardAt: -Infinity, askedAt: -Infinity, failed: 0, next: null, second: -Infinity, count: 0 };
    this.ends.set(id, p);
    this.begin(id, p, now);
  }

  left(id: string): void {
    const p = this.ends.get(id);
    this.ends.delete(id);
    if (!p) return;
    const { line } = p;
    p.line = null; // whatever that try still brings is of no use
    line?.close();
  }

  answered(id: string, m: Direct): void {
    const p = this.ends.get(id);
    if (!p?.line || p.answered || m.id !== p.id) return;
    p.answered = true;
    const { line } = p;
    line.answer(m.sdp).catch(() => { if (p.line === line) this.end(p, performance.now()); });
  }

  /** Once a picture. */
  tick(now: number): void {
    if (now - this.tickedAt > ASLEEP) this.awake = now;
    this.tickedAt = now;
    for (const [id, p] of this.ends) {
      if (!p.line) {
        if (p.next !== null && now >= p.next) this.begin(id, p, now);
      } else if (now - Math.max(p.began, p.heardAt, this.awake) >= GIVE_UP) this.end(p, now);
      else if (this.o.ask && p.open && now - p.askedAt >= ASK) {
        p.askedAt = now;
        this.send(id, this.o.ask(id, now));
      }
    }
  }

  /** Whether it has joined and not left; there may be no line all the same. */
  knows(id: string): boolean { return this.ends.has(id); }

  alive(id: string, now: number, within: number = ALIVE): boolean {
    const p = this.ends.get(id);
    return p?.open === true && now - p.heardAt <= within;
  }

  /** How it goes; null when there is none, or it is not known yet. */
  way(id: string): LineWay | null { return this.ends.get(id)?.way ?? null; }

  /** False when there is no line; whether it arrives nobody knows. */
  send(id: string, raw: string | ArrayBuffer): boolean {
    const p = this.ends.get(id);
    if (!p?.line || !p.open) return false;
    p.line.send(raw);
    return true;
  }

  private begin(end: string, p: End, now: number): void {
    const id = ++this.ids;
    Object.assign(p, { id, answered: false, open: false, way: null, began: now, heardAt: -Infinity, askedAt: -Infinity, next: null });
    /** This try is not over yet. */
    const on = (): boolean => p.id === id && p.line !== null;
    let line: Rtc;
    try {
      line = this.o.open({
        open: () => { if (on()) p.open = true; },
        message: (raw) => { if (on()) this.take(end, p, raw); },
        way: (w) => { if (on()) p.way = w; },
        closed: () => { if (on()) this.end(p, performance.now()); },
      }, end);
    } catch {
      return; // never here
    }
    p.line = line;
    line.offer().then((sdp) => { if (on()) this.o.offer(end, { type: 'direct', id, sdp }); }, () => { if (on()) this.end(p, performance.now()); });
  }

  private end(p: End, now: number): void {
    const { line } = p;
    p.line = null;
    p.open = false;
    p.way = null;
    if (p.heardAt - p.began >= GOOD) p.failed = 0;
    const wait = AGAIN[p.failed++];
    p.next = wait === undefined ? null : now + wait;
    line?.close();
  }

  private take(id: string, p: End, raw: string): void {
    const now = performance.now();
    if (now - p.second >= 1000) [p.second, p.count] = [now, 0];
    if (++p.count > MAX_A_SECOND || raw.length > MAX_RAW) return;
    const before = p.heardAt;
    p.heardAt = now; // first: whoever takes it may ask whether the line lives
    if (!this.o.take(id, raw)) p.heardAt = before;
  }
}
