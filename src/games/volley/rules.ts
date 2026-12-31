import type { ClipTime } from '../../core/stage/puppet.ts';
import type { Difficulty } from '../../core/types.ts';

/** The court, m: half as wide and half as long, the net, and the ball; `g`: how fast it falls. */
export const COURT = { x: 3.3, z: 4.9, net: 2.24, ball: 0.15, g: 8.2 } as const;
/** A jump: how high, m, and how long, s; and how high a spike is hit. */
export const JUMP = { high: 0.78, sec: 0.98, spike: 2.84 } as const;
/** A move this near to the moment, s, is good, and one that near is perfect. A spike has more room, as it is made in the air. */
export const TIMING = { good: 0.2, perfect: 0.075, spike: 0.21, best: 0.085, early: 0.4 } as const;
/** A serve: from the start until it is thrown up, and until it is hit, s. */
export const SERVE = { up: 0.3, hit: 1.16 } as const;
export const LEVELS: Readonly<Record<Difficulty | 'mate', { digs: number; spikes: number; blocks: number; quick: number }>> = {
  easy: { digs: 0.3, spikes: 0.62, blocks: 0.05, quick: 0.05 }, normal: { digs: 0.49, spikes: 0.8, blocks: 0.14, quick: 0.2 }, hard: { digs: 0.7, spikes: 0.92, blocks: 0.24, quick: 0.35 }, mate: { digs: 0.5, spikes: 0.84, blocks: 0.12, quick: 0 },
};
export const CLIPS = {
  dig: { from: -0.5, wait: -0.09, to: 0.55 }, set: { from: -0.5, wait: -0.09, to: 0.52 }, spike: { from: -0.74, wait: -0.11, to: 0.68 }, block: { from: -0.56, wait: 0.02, to: 0.64 }, toss: { from: -0.32, wait: -0.12, to: 0.3 },
} satisfies Record<string, ClipTime>;
export type Touch = 'receive' | 'set' | 'spike';
/** Where they stand for the ball, from it, as they see it: to the right and behind, m. */
export const STAND: Readonly<Record<Touch, readonly [right: number, behind: number]>> = { receive: [0, 0.66], set: [0, 0.24], spike: [-0.15, 0.34] };
