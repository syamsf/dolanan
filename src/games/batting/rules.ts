import type { Difficulty } from '../../core/types.ts';

/** Home plate is the origin, the field is ahead at -z, x to the batter's right as seen from behind the plate. m, s. */
export const B = {
  /** in the contest; outs for a side, strikes for an out, and bad ones for a walk */
  pitches: 10, outs: 3, strikes: 3, balls: 3,
  /** from the hand to the plate; and how much sooner a pitch gets there that was thrown well, as a part of that */
  fly: { fast: 0.5, slow: 0.95, curve: 0.72, bad: 0.66 }, quicker: 0.16,
  /** the pitcher's wind-up, and how long before the ball leaves the hand the ring on it is closed; within so many s of that a throw is perfect, or good */
  wind: 1.15, closes: 0.12, throwPerfect: 0.06, throwGood: 0.14,
  /** from the swing until the bat meets the ball, and the least of it that is left when the news of it is late; within so many s of the right moment */
  lead: 0.09, leastLead: 0.03, perfect: 0.045, good: 0.11, edge: 0.18,
  /** the rings of the contest, the fence and how high it is, the pitcher, and from base to base, m */
  rings: [14, 24, 34], fence: 40, wall: 2.5, mound: 12, base: 15,
  /** the ball off the bat, m/s: the softest and the hardest; gravity, air, how it bounces and how it rolls */
  soft: 11, hard: 25.8, g: 9.8, air: 0.0052, bounce: 0.45, grip: 0.74, roll: 3.2,
  /** a runner and a fielder, m/s; until each goes; how far a fielder reaches, and how high, m; a throw, m/s, and until it leaves the hand */
  run: 5.6, field: 3.5, off: 0.35, sees: 0.45, reach: 0.55, high: 2.2, throws: 17, turn: 0.75,
  /** until a pitch is chosen for somebody who does not; between two sides; and after the last ball until the results */
  picks: 14, swap: 2.4, over: 1.6,
  /** so many bad ones may a person pitch in the contest; and so many more innings at most when it is level */
  bads: 3, extra: 4,
} as const;
export type Pitch = 'fast' | 'slow' | 'curve' | 'bad';
export const KINDS: readonly Pitch[] = ['fast', 'slow', 'curve', 'bad'];

const D = B.base * Math.SQRT1_2;
export interface Flat { x: number; z: number }
/** Home, first, second, third, and home again. */
export const BASES: readonly Flat[] = [{ x: 0, z: 0 }, { x: D, z: -D }, { x: 0, z: -2 * D }, { x: -D, z: -D }, { x: 0, z: 0 }];
/** Where the six stand: pitcher, first base, short stop, left, centre, right. */
export const FIELD: readonly Flat[] = [{ x: 0, z: -B.mound }, { x: 9.4, z: -13.6 }, { x: -6, z: -17 }, { x: -14, z: -25.5 }, { x: 0.5, z: -30 }, { x: 14, z: -25.5 }];
/** Who covers a base when the ball is thrown there. */
export const COVERS = [0, 1, 2, 2, 0] as const;

export interface Level {
  /** how far off its swing is, s (a spread); and how often it swings at a bad one */
  off: number;
  chase: number;
  /** how it mixes its pitches: fast, slow, curve, bad */
  mix: readonly [number, number, number, number];
}
export const LEVELS: Readonly<Record<Difficulty, Level>> = {
  easy: { off: 0.14, chase: 0.55, mix: [4, 3, 1, 3] },
  normal: { off: 0.1, chase: 0.4, mix: [3, 3, 2.4, 2.4] },
  hard: { off: 0.072, chase: 0.22, mix: [3, 3, 3.4, 2] },
};
