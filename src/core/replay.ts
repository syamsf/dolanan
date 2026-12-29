import type { Vec3 } from './vec.ts';

/** The end of a great point once more. All times in s. */
export const REPLAY = {
  /** From so long before the last hit until so long after the ball first came down. */
  before: 0.5,
  past: 0.2,
  /** Slowest from so long before the hit and the landing to as long after the hit. */
  near: 0.1,
  /** How long each part takes to show: up to the hit, through it, and the landing. */
  takes: { before: 0.6, hit: 0.8, landing: 0.9 },
  /** ... and the flight between: at this part of its real speed, but no longer than `most`. */
  flight: { speed: 0.6, most: 0.7 },
  /** A swing before this is still from the point itself, and so is a serve this soon after the replay. */
  skipFrom: 0.3,
  /** A rally of so many hits is worth one, and so many points without one lie between two of them. */
  rally: 10,
  apart: 3,
} as const;

/** `clock`: the match time that is shown now, s; `hit` and `down`: the last hit, and where and when the ball first came down after it. */
export interface ReplayView {
  clock: number;
  hit: { slot: number; clock: number; pos: Vec3 };
  down: { clock: number; pos: Vec3 };
}

/** How a flight of so many seconds is shown: how long it takes, and what moment, from the hit, is shown `t` s into it. It never goes back, and never changes its speed with a jerk. */
export function replayClock(flight: number): { sec: number; at(t: number): number } {
  const { before, past, takes, flight: between } = REPLAY;
  const near = Math.min(REPLAY.near, flight / 2);
  const free = flight - 2 * near;
  const shown = [-before, -near, near, flight - near, flight + past];
  const parts = [takes.before, takes.hit, Math.min(free / between.speed, between.most), takes.landing];
  // Nothing between the hit and the landing: a part that takes no time has no speed.
  if (parts[2]! < 0.02) {
    shown.splice(3, 1);
    parts.splice(2, 1);
  }
  const times = parts.reduce((all, p) => [...all, all.at(-1)! + p], [0]);
  const slopes = parts.map((p, i) => (shown[i + 1]! - shown[i]!) / p);
  // The speed where two parts meet lies between theirs, so that it only ever goes forward.
  const speeds = shown.map((_, i) => {
    const [a, b] = [slopes[i - 1], slopes[i]];
    return a === undefined ? b! : b === undefined ? a : (2 * a * b) / (a + b);
  });
  const sec = times.at(-1)!;
  return {
    sec,
    at(t) {
      const now = Math.min(sec, Math.max(0, t));
      let i = 0;
      while (i < parts.length - 1 && now >= times[i + 1]!) i++;
      const [w, k] = [parts[i]!, (now - times[i]!) / parts[i]!];
      const [k2, k3] = [k * k, k * k * k];
      return (2 * k3 - 3 * k2 + 1) * shown[i]! + (k3 - 2 * k2 + k) * w * speeds[i]! + (3 * k2 - 2 * k3) * shown[i + 1]! + (k3 - k2) * w * speeds[i + 1]!;
    },
  };
}

/** Which points of a match are shown once more. Both court sports keep one, and it only makes the pause after a point longer. */
export class Replays {
  private hits = 0;
  private last: (ReplayView['hit'] & { smash: boolean; always: boolean }) | null = null;
  private down: ReplayView['down'] | null = null;
  /** Points since the last one shown. */
  private since = Infinity;
  private now: { from: number; clock: ReturnType<typeof replayClock>; hit: ReplayView['hit']; down: ReplayView['down'] } | null = null;
  private ended = false;

  /** The next serve is due. */
  begin(): void {
    this.hits = 0;
    this.last = this.down = this.now = null;
    this.ended = false;
  }

  /** `always`: if it wins the point that is shown, however lately another one was. */
  hit(slot: number, clock: number, pos: Vec3, smash: boolean, always = false): void {
    this.hits++;
    this.last = { slot, clock, pos: { ...pos }, smash, always };
    this.down = null;
  }

  /** The ball came down where it should. Only the first time after a hit counts. */
  landed(clock: number, pos: Vec3): void {
    this.down ??= { clock, pos: { ...pos } };
  }

  /** The point is over, and the usual pause lasts until `from`. `won`: by whoever hit last; `final`: it was the last of the match; `people`: someone is there to see it. */
  over(from: number, { won, final, people }: { won: boolean; final: boolean; people: boolean }): void {
    const { last, down } = this;
    this.since++;
    if (!last || !down || !won || !people) return;
    if (!final && !last.always && (this.since <= REPLAY.apart || (!last.smash && this.hits < REPLAY.rally))) return;
    const { slot, clock, pos } = last;
    this.now = { from, clock: replayClock(down.clock - clock), hit: { slot, clock, pos }, down };
    this.since = 0;
  }

  /** How much longer the pause is, s. */
  get sec(): number { return this.now && !this.ended ? this.now.clock.sec : 0; }

  /** Whether this point had one. */
  get shown(): boolean { return this.now !== null; }

  view(t: number): ReplayView | null {
    const { now } = this;
    if (!now || this.ended || t < now.from - 1e-9) return null;
    return { clock: now.hit.clock + now.clock.at(t - now.from), hit: now.hit, down: now.down };
  }

  /** Someone who plays swung at `t`, as they saw it. True when that was during the replay, and so nothing else; it ends it, unless it is only just there. */
  skip(t: number): boolean {
    if (!this.now || t < this.now.from) return false;
    if (t >= this.now.from + REPLAY.skipFrom) this.ended = true;
    return true;
  }
}
