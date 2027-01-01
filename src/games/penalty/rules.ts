import type { Difficulty } from '../../core/types.ts';

/** The spot is the origin, the goal is ahead at z = -far; x to the shooter's right, y up. m, s. */
export const P = {
  far: 9, post: 2.9, bar: 2.2, tube: 0.06, deep: 1.7, r: 0.11,
  /** the run-up; from when the leg begins to shake, and until it goes by itself; from letting go until the foot meets the ball at the soonest */
  run: 1.3, shaky: 2.1, most: 3.4, lead: 0.1,
  /** m/s: the softest and the hardest shot; how far off a shot goes, m: always, and more for the hardest, from `from` on, and for a leg that shakes */
  soft: 11.5, hard: 27, off: 0.07, wild: 0.6, from: 0.55,
  /** the ball: gravity, air, and how it bounces off grass and off wood */
  g: 9.8, air: 0.011, grass: 0.58, wood: 0.66,
  /** the keeper: where they stand before the line, and how far to a side they may step; s before they move, m/s through the air, how far they get, m; the fastest ball they can hold, m/s */
  stand: 0.35, step: 1, push: 0.14, quick: 6.8, reach: 2.6, catches: 18.5,
  /** s: until a computer begins to run; until somebody who does nothing has to; after a kick; after the last one until the results */
  ready: 1.1, waits: 14, after: 2.3, over: 2.2,
  /** how fast time goes once both have moved */
  slow: 0.42,
  /** where one may look: to a side, and up, m */
  wide: 3.7, low: 0.12, high: 2.9,
} as const;
export const LINE = -P.far;
export const KEEPER_Z = LINE + P.stand;

/**
 * A hand that holds the string. So far goes the aim for each degree it turns, m: a little up to `wide` degrees, and `more` for each one after that. Less of a pull than `least` is none, and
 * after so long without news from the phone nobody holds it, s. After a shorter break the phone counts from 0 again: from further than `anew` degrees that is another pull.
 */
export const HAND = { side: 0.17, up: 0.13, wide: 9, more: 0.16, least: 0.2, lost: 0.6, anew: 2 } as const;
/** ... and with keys: m/s to a side and up; s until the power is full; and how fast one steps aside as keeper, m/s. */
export const KEYS = { side: 3, up: 2.2, full: 1.15, step: 2 } as const;
/** As keeper: a move made so long before the kick is a guess, and counts as it is struck, s. */
export const GUESS = 0.3;

export interface Level {
  /** how often the keeper goes where one looks, and does not just guess */
  trust: number;
  /** the keeper sees where one looks so late, s, and so unclearly, m; goes so long after the kick, s; and goes too early when one waits, a second */
  late: number;
  blur: number;
  slow: number;
  early: number;
  /** its own shots: how near to the corner, how hard, how often it looks the other way first, and how far off they go, m */
  corner: number;
  power: readonly [number, number];
  feint: number;
  off: number;
}
export const LEVELS: Readonly<Record<Difficulty, Level>> = {
  easy: { trust: 0.9, late: 0.62, blur: 0.8, slow: 0.1, early: 0.7, corner: 0.55, power: [0, 0.22], feint: 0, off: 0.42 },
  normal: { trust: 0.74, late: 0.48, blur: 0.66, slow: 0.02, early: 0.5, corner: 0.76, power: [0.06, 0.36], feint: 0.24, off: 0.42 },
  hard: { trust: 0.66, late: 0.34, blur: 0.5, slow: -0.05, early: 0.3, corner: 0.88, power: [0.14, 0.44], feint: 0.45, off: 0.34 },
};
