import type { Lane } from './aim.ts';
import type { HitKind, Quality } from './game.ts';
import type { Vec3 } from './vec.ts';

/** A swing as the player made it. `ageSec`: how long before now that was. */
export interface SwingFacts { ageSec: number; power: number; side: string; tip?: number; point?: number; drop?: boolean; lane?: Lane }

/**
 * Where a match reports what happens in it, for the record (core/recorder.ts). It only listens: a match
 * plays the same with and without one. Times are match time, s.
 */
export interface MatchLog {
  /** `slot` gets to play the ball at `at`; it was hit at `since`. Said again for one flight if the net changes it. */
  faced(f: { slot: number; ai: boolean; since: number; at: number; run: number; height: number }): void;
  /** What an AI drew for the ball it faces: its timing, s, its shot, and whether a drop fooled it. */
  planned(p: { slot: number; timing: number; shot: string; fooled: boolean }): void;
  /**
   * A human's swing. `counted`: judged against the ball; `early`, `late`, `lag`: why it was not (in tennis `early`
   * is also a return swung before the serve has bounced, however close to the ideal moment); `extra`: after
   * the one that counted; `stray`: nothing to hit; `serve`. `timing`: from the ideal moment, s.
   */
  swung(slot: number, how: 'counted' | 'early' | 'late' | 'lag' | 'extra' | 'stray' | 'serve', timing: number | null, s: SwingFacts, now: number): void;
  /** The ball left `slot`'s racket at `at`. */
  struck(h: { slot: number; ai: boolean; at: number; serve: boolean; shot: string; quality: Quality; timing: number | null; target: Vec3; kind?: HitKind }): void;
  /** A serve swing that did not meet the toss. */
  serveMissed(m: { slot: number; ai: boolean; at: number; timing: number }): void;
  /** The serve was no good and is taken again. */
  serveAgain(why: 'fault' | 'let', at: number): void;
  /** `reason`: how it ended: in, out, net, doubleFault or dead. */
  point(team: 0 | 1, reason: string, at: number): void;
}
