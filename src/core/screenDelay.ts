import { supersedes, type SwingMark } from './windup.ts';

/** How late the screen shows the picture (a TV often does), so that swings are judged by what the players saw. */
export const SCREEN_DELAY = { max: 200, step: 10 } as const; // ms

const KEY = 'screenDelayMs';
type Store = Pick<Storage, 'getItem' | 'setItem'>;

/** `ms` as the setting can hold it: a step from 0 to the most. */
export const screenDelayMs = (ms: number): number =>
  Number.isFinite(ms) ? Math.min(SCREEN_DELAY.max, Math.max(0, Math.round(ms / SCREEN_DELAY.step) * SCREEN_DELAY.step)) : 0;

/** The setting kept in this browser. `store` is asked for late: just touching localStorage can throw. */
export function loadScreenDelay(store: () => Store): number {
  try {
    return screenDelayMs(Number(store().getItem(KEY)));
  } catch {
    return 0;
  }
}

export function saveScreenDelay(store: () => Store, ms: number): void {
  try {
    store().setItem(KEY, String(ms));
  } catch {
    // Storage is blocked or full: the setting still holds until the page is closed.
  }
}

const TEST = {
  /** A ring closes this often, ms. */
  beat: 1500,
  /** The first beats are for finding the rhythm. */
  warmUp: 2,
  swings: 8,
  /** After the last swing, wait this long, ms: it may have been the wind-up. */
  settle: 700,
  /** The middle half of the swings must lie within this, ms, or the result says little. */
  steady: 120,
  /** A middle outside this, ms, is no screen's doing: they swung ahead of the rings, or only once they had met. */
  likely: [-100, 230],
} as const;

/**
 * Measures the delay: rings close on a steady beat and somebody swings along. Whoever sees the picture late swings
 * late by as much. Times are on the host's clock, ms.
 */
export class ScreenDelayTest {
  /** Each person's swing for each beat. */
  private readonly swings = new Map<string, Map<number, SwingMark>>();
  /** The first to finish, and when their last swing was. */
  private first: { beats: Map<number, SwingMark>; at: number } | null = null;

  constructor(private readonly start: number) {}

  /** Swings that count so far, of whoever has the most. */
  get done(): number { return Math.min(TEST.swings, Math.max(0, ...[...this.swings.values()].map((b) => b.size))); }
  get total(): number { return TEST.swings; }

  /** How far the ring still has to close at `now`: 1 just after a beat, 0 on the next. */
  ring(now: number): number {
    const k = ((now - this.start) / TEST.beat) % 1;
    return 1 - (k < 0 ? k + 1 : k);
  }

  /** `who` swung. One swing counts for each beat: the first, or as in a match the real one after a wind-up. */
  swing(who: string, s: SwingMark): void {
    const beat = Math.round((s.ms - this.start) / TEST.beat);
    if (beat <= TEST.warmUp || (this.first && this.first.beats !== this.swings.get(who))) return;
    const beats = this.swings.get(who) ?? new Map<number, SwingMark>();
    this.swings.set(who, beats);
    const held = beats.get(beat);
    if (held ? !supersedes(held, s) : beats.size >= TEST.swings) return;
    beats.set(beat, s);
    if (beats.size >= TEST.swings) this.first = { beats, at: s.ms };
  }

  /** The setting this comes to, `unsure` when the swings don't tell, or null while it goes on. */
  result(now: number): number | 'unsure' | null {
    if (!this.first || now < this.first.at + TEST.settle) return null;
    const s = [...this.first.beats].map(([beat, m]) => m.ms - this.start - beat * TEST.beat).sort((a, b) => a - b);
    const at = (share: number): number => {
      const i = share * (s.length - 1);
      const low = Math.floor(i);
      return s[low]! + (s[Math.ceil(i)]! - s[low]!) * (i - low);
    };
    const middle = at(0.5);
    const sure = at(0.75) - at(0.25) <= TEST.steady && middle >= TEST.likely[0] && middle <= TEST.likely[1];
    return sure ? screenDelayMs(middle) : 'unsure';
  }
}
