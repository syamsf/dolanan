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
  /** a runner, parts of that for whoever only has to get there, and on a home run, and a fielder, m/s; until each goes; how far a fielder reaches, and how high, m; a throw, m/s, */
  run: 5.3, jog: 0.85, trot: 1.7, field: 3.9, off: 0.4, sees: 0.42, reach: 0.6, high: 2.3, throws: 19,
  /** met just right: so much harder, and so far beside the middle, rad: between those who stand there */
  rocket: 1.07, gaps: [0.16, 0.34],
  /** a hand that closes the glove within so many s of the ball always holds it; and how long it takes to pick one up that was dropped, s */
  grabs: 0.24, fumble: 0.85,
  /** until a pitch is chosen for somebody who does not; between two sides; and after the last ball until the results */
  picks: 14, swap: 2.4, over: 1.6,
  /** so many runs in one turn at bat, and the sides change: nobody stands in the field for ever */
  most: 5,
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
  /** its field: how often it holds a high ball, and one on the ground, and how long it has it before it throws, s; and how fast its runners are, against the usual */
  holds: number;
  picks: number;
  turn: number;
  legs: number;
}
/** A person's field: what it does when the hand does nothing; and how fast they run who do not pump at all, and with all they have, against the usual. */
export const OWN = { holds: 0.5, picks: 0.8, turn: 0.85, legs: [0.84, 1.24] } as const;
/** The phone is pumped: from so many deg/s on, and with all one has; how fast that is told, 1/s; and what one push of a key is worth, and how fast that goes, 1/s. */
export const PUMP = { from: 110, full: 430, rate: 4.5, key: 0.34, fades: 0.8 } as const;
export const LEVELS: Readonly<Record<Difficulty, Level>> = {
  easy: { off: 0.14, chase: 0.55, mix: [4, 3, 1, 3], holds: 0.78, picks: 0.9, turn: 0.85, legs: 0.92 },
  normal: { off: 0.1, chase: 0.4, mix: [3, 3, 2.4, 2.4], holds: 0.88, picks: 0.95, turn: 0.62, legs: 0.98 },
  hard: { off: 0.072, chase: 0.22, mix: [3, 3, 3.4, 2], holds: 0.95, picks: 0.98, turn: 0.5, legs: 1.05 },
};
