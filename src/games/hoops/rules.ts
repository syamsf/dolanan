import type { ClipTime } from '../../core/stage/puppet.ts';
import type { Difficulty } from '../../core/types.ts';

/** How far from the ring they stand, m, and where on that line, rad from the middle; everyone goes on by one place after each turn. */
export const ARC = 5;
export const PLACES = [-0.98, -0.33, 0.33, 0.98] as const;
/** A shot, s: from the gathering to the best moment; how near to it is perfect or good; how long the ball can be held; how high the jump is, m; and until the next ball is in their hands. */
export const SHOT = { full: 0.62, perfect: 0.055, good: 0.13, most: 1.05, up: 0.4, next: 0.66 } as const;
/** Every fifth ball is golden and counts double. After so many in a row a player is on fire: one more for each, and a hand that is steadier. */
export const GOLD = 5;
export const FIRE = 3;
/** s: before it begins, to go on by one place, and for the last balls. A ball that is still in the air when the time at a place is up counts double. */
export const TIMES = { ready: 1.6, move: 2.7, last: 2.2 } as const;
/** How often the computer shoots well, 0..1, and how long it waits between two shots, s. */
export const LEVELS: Readonly<Record<Difficulty, { sure: number; wait: number }>> = { easy: { sure: 0.3, wait: 1.1 }, normal: { sure: 0.66, wait: 0.78 }, hard: { sure: 0.79, wait: 0.66 } };
/** One of the computers is a little better than the other. */
export const EACH = [0, 0.06, -0.05, 0.01] as const;
export const CLIPS = { shot: { from: -0.64, wait: -0.12, to: 0.78 }, pick: { from: 0, wait: -0.12, to: 0.46 } } satisfies Record<string, ClipTime>;
