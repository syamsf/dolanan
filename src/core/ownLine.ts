/** The last round trips of one line, ms. */
export class Trips {
  private readonly all: number[] = [];
  constructor(private readonly keep: number) {}

  add(ms: number): void { if (this.all.push(ms) > this.keep) this.all.shift(); }
  clear(): void { this.all.length = 0; }
  get n(): number { return this.all.length; }
  median(): number | null { return this.at((n) => (n - 1) >> 1); }
  /** What the worst tenth takes at least: one late answer among many says nothing. */
  high(): number | null { return this.at((n) => Math.floor(n * 0.9)); }

  /** All but the worst one. */
  most(): number | null { return this.at((n) => Math.max(0, n - 2)); }

  private at(which: (n: number) => number): number | null {
    return [...this.all].sort((a, b) => a - b)[which(this.all.length)] ?? null;
  }
}

/** A word that is only said, or taken back, once it has been so for a while: nothing is to flicker. */
export class Held<T> {
  private next: { want: T; since: number } | null = null;
  constructor(private shown: T) {}

  tell(want: T, now: number): T {
    if (want === this.shown) this.next = null;
    else if (this.next?.want !== want) this.next = { want, since: now };
    else if (now - this.next.since >= HOLD_MS) [this.shown, this.next] = [want, null];
    return this.shown;
  }
}
const HOLD_MS = 5000;

/**
 * Of the last 30 answers. Measured on a laptop whose Wi-Fi dozed between two packets: the worst tenth took 42 ms more than usual; with it kept awake 2 to 9. `calm`: there is less than
 * that between the usual and all but the worst one.
 */
const KEEP = 30;
const OWN = { enough: 20, wobble: 30, calm: 15 } as const;
const SOME = 5;
/** So long without a picture, ms, and the page was busy, or nobody looked at it: an answer then waited for the page, and not for the line. */
const BUSY_MS = 40;
/** A page that draws this quickly holds nothing up, ms a picture. */
const QUICK_MS = 17;
/** Without a picture for so long nobody looks at the page, ms; and after that much of it things are as they were. */
const ASLEEP_MS = 1000;
const AWAKE_MS = 3000;

/** This computer's own way to the server and back, asked for once a second. Times in ms. */
export class OwnLine {
  private readonly trips = new Trips(KEEP);
  private held = new Held(false);
  private last = -Infinity;
  /** When it was last seen that the page had been busy. */
  private busyAt = -Infinity;
  /** Since when it is looked at. */
  private since = 0;
  /** How long a picture takes lately, ms. */
  private picture = QUICK_MS;

  /** Once a picture. */
  frame(now: number): void {
    const took = now - this.last;
    if (took > ASLEEP_MS) this.since = now;
    if (took > BUSY_MS) this.busyAt = Math.max(this.busyAt, now);
    else this.picture += (took - this.picture) * 0.05;
    this.last = now;
  }

  /** Something large comes over the line: what is asked before `until` says nothing. */
  distract(until: number): void { this.busyAt = Math.max(this.busyAt, until); }

  /** Somebody looks at the page, and has for a while. */
  watched(now: number): boolean { return now - this.last <= ASLEEP_MS && now - this.since >= AWAKE_MS; }

  /** Whether what was asked at `since` and is there `now` says something about the line. */
  fair(since: number, now: number): boolean { return this.busyAt <= since && now - this.last <= BUSY_MS; }

  /** The answer to the question of `t`: how long it took, or null when that says nothing. */
  answered(t: number, now: number): number | null {
    if (!this.fair(t, now)) return null;
    this.trips.add(now - t);
    return now - t;
  }

  /** The line was lost. */
  clear(): void {
    this.trips.clear();
    this.held = new Held(false);
  }

  get ms(): number | null { return this.trips.n < SOME ? null : this.trips.median(); }
  get high(): number | null { return this.trips.n < SOME ? null : this.trips.high(); }

  /** What the last answers say, once there are enough to judge by. */
  get known(): { mid: number; high: number } | null { return this.trips.n < OWN.enough ? null : { mid: this.trips.median()!, high: this.trips.high()! }; }

  /** It is known to be steady. */
  get calm(): boolean { return this.trips.n >= OWN.enough && this.trips.most()! - this.trips.median()! < OWN.calm; }

  unsteady(now: number): boolean {
    // An answer may have had to wait for one picture.
    const bound = OWN.wobble + 2 * Math.max(0, this.picture - QUICK_MS);
    return this.held.tell(this.trips.n >= OWN.enough && this.trips.high()! - this.trips.median()! >= bound, now);
  }
}
