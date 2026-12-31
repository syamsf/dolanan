import type { Difficulty } from '../../core/types.ts';

/** The table, m: half as wide and half as long, a ball, how high the cloth is, and a pocket: where a ball falls, and where the cushion ends; `most`: how fast the hardest shot is, m/s. */
export const T = { x: 0.72, z: 1.44, r: 0.042, high: 0.84, pot: 0.086, mouth: 0.128, most: 5.4 } as const;

/** What changes the next shot. */
export type Charm = 'sight' | 'big' | 'magnet' | 'ghost' | 'bomb' | 'heavy' | 'again' | 'shaky';
export const CHARMS: Readonly<Record<Charm, { name: string; what: string }>> = {
  sight: { name: 'Long sight', what: 'See the whole way of the ball' },
  big: { name: 'Wide pockets', what: 'Pockets are bigger' },
  magnet: { name: 'Magnet', what: 'Pockets pull the balls in' },
  ghost: { name: 'Ghost ball', what: 'Goes through their balls' },
  bomb: { name: 'Bomb', what: 'The first ball explodes' },
  heavy: { name: 'Heavy ball', what: 'Pushes everything aside' },
  again: { name: 'One more go', what: 'A miss costs nothing' },
  shaky: { name: 'Shaky hands', what: 'Their next shot trembles' },
};
export const ALL_CHARMS = Object.keys(CHARMS) as Charm[];
/** So many may one have at once, and so many are there to choose from before it begins. */
export const MOST = 3;
export const OFFERED = 3;

/** How sure the hand of the computer is, 0..1; how often it plays a charm; and how many of its shots it looks at a spin for. `help`: a person's cue goes to a shot that is in if it is so near, rad. */
export const LEVELS: Readonly<Record<Difficulty, { sure: number; charms: number; clever: number; help: number }>> = { easy: { sure: 0.1, charms: 0.2, clever: 0, help: 0.03 }, normal: { sure: 0.5, charms: 0.4, clever: 0.3, help: 0.021 }, hard: { sure: 0.78, charms: 0.6, clever: 0.8, help: 0.011 } };

/** How it is aimed with a phone: rad on the table for each rad of the hand; from so far on it turns on by itself, so fast; and a hand quicker than that, deg/s, is not aiming. */
export const AIM = { gain: 0.5, edge: 0.42, on: 1.9, quick: 140, before: 0.24 } as const;
/** ... and with keys: slowly at first. */
export const KEYS = { slow: 0.16, more: 1.3, most: 1.2, pull: 1.15 } as const;
/** One step of the spin, of 1 in the middle to the edge of the white ball. */
export const SPIN = { step: 0.45, most: 0.9 } as const;
/** s: how long there is to choose a charm; a shot from the cue's start to the ball; what it came to is looked at; and to see who has won. */
export const TIMES = { pick: 12, strike: 0.085, show: 1.1, over: 1.3, ready: 0.35 } as const;
