import type { ClipTime } from '../../core/stage/puppet.ts';
import type { Difficulty } from '../../core/types.ts';

/** Half a court, m: how far from the ring the line of three points is; how far to the side one may run, and how near and far from the ring. */
export const COURT = { arc: 5, x: 4.6, near: 0.6, far: 7.4 } as const;
/** A shot, s: from the jump to the best moment, how near to it is perfect or good, and how long one can hang there; how high, m. */
export const SHOT = { full: 0.62, perfect: 0.06, good: 0.14, most: 1, up: 0.42 } as const;
/** So near to the ring a jump with the ball is a dunk, m; and how long that takes, s. */
export const DUNK = { from: 2.5, sec: 0.62 } as const;
/** How far one gets at the ball of another, m: to steal it, to stop a pass, and to be in the way of a shot. */
export const REACH = { steal: 1.8, pass: 1.15, block: 1.75, press: 1.5 } as const;
/** s: how long a side may have the ball, a quick step to the side, how long after a steal one stands, and how long whoever fell for a step does; and whoever does nothing with the ball for so long passes it. */
export const TIMES = { clock: 14, dash: 0.42, slip: 0.55, fooled: 0.6, ready: 1.2, scored: 2.5, quiet: 5 } as const;
/** How long a match lasts at most for each point it is played to, s. */
export const PER_POINT = 9;
/** How fast they run, m/s: with the ball, without it, on a quick step, and when they slipped. */
export const SPEED = { ball: 3.7, free: 4.1, dash: 6.4, slip: 0.8 } as const;
/** The computer: how often its shot is timed well, how often it stops one, steals, and falls for a step to the side, 0..1. */
export const LEVELS: Readonly<Record<Difficulty | 'mate', { shot: number; block: number; steal: number; fooled: number }>> = {
  easy: { shot: 0.38, block: 0.22, steal: 0.13, fooled: 0.75 }, normal: { shot: 0.66, block: 0.43, steal: 0.28, fooled: 0.5 }, hard: { shot: 0.8, block: 0.52, steal: 0.36, fooled: 0.35 }, mate: { shot: 0.45, block: 0.2, steal: 0.12, fooled: 0.6 },
};
/** How a phone steers: turned so far from where it was, rad, is a full run; less than `none` of that is no steering; and a hand quicker than that, deg/s, is not steering. */
export const STEER = { full: 0.36, none: 0.3, quick: 170 } as const;
export const CLIPS = {
  shot: { from: -0.64, wait: -0.12, to: 0.78 }, steal: { from: -0.16, wait: -0.12, to: 0.46 }, block: { from: -0.3, wait: -0.12, to: 0.5 }, pass: { from: -0.16, wait: -0.12, to: 0.36 }, dunk: { from: -0.7, wait: -0.12, to: 0.6 },
} satisfies Record<string, ClipTime>;
