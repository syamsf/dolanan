import type { Difficulty } from '../../core/types.ts';

/** The table, m: half as wide and half as long, a ball, how high the cloth is, and a pocket: where a ball falls, and where the cushion ends; `most`: how fast the hardest shot is, m/s. */
export const T = { x: 0.72, z: 1.44, r: 0.042, high: 0.84, pot: 0.086, mouth: 0.128, most: 5.4 } as const;

/** What changes the next shot. */
export type Charm = 'sight' | 'big' | 'magnet' | 'ghost' | 'bomb' | 'heavy' | 'again' | 'shaky';
export const CHARMS: Readonly<Record<Charm, { name: string; /** in Indonesian, on the phone */ id: string; what: string }>> = {
  sight: { name: 'Long sight', id: 'Mata jauh', what: 'See the whole way of the ball' },
  big: { name: 'Wide pockets', id: 'Lubang lebar', what: 'Pockets are bigger' },
  magnet: { name: 'Magnet', id: 'Magnet', what: 'Pockets pull the balls in' },
  ghost: { name: 'Ghost ball', id: 'Bola hantu', what: 'Goes through their balls' },
  bomb: { name: 'Bomb', id: 'Bom', what: 'The first ball explodes' },
  heavy: { name: 'Heavy ball', id: 'Bola berat', what: 'Pushes everything aside' },
  again: { name: 'One more go', id: 'Sekali lagi', what: 'A miss costs nothing' },
  shaky: { name: 'Shaky hands', id: 'Tangan gemetar', what: 'Their next shot trembles' },
};
export const ALL_CHARMS = Object.keys(CHARMS) as Charm[];
/** So many may one have at once, and so many are there to choose from before it begins. */
export const MOST = 3;
export const OFFERED = 3;

/** How sure the hand of the computer is, 0..1; how often it plays a charm; and how many of its shots it looks at a spin for. `help`: a person's cue goes to a shot that is in if it is so near, rad. */
export const LEVELS: Readonly<Record<Difficulty, { sure: number; charms: number; clever: number; help: number }>> = { easy: { sure: 0.1, charms: 0.2, clever: 0, help: 0.03 }, normal: { sure: 0.5, charms: 0.4, clever: 0.3, help: 0.021 }, hard: { sure: 0.78, charms: 0.6, clever: 0.8, help: 0.011 } };

/** How it is aimed with a thumb: rad for a whole width of the pad, slowly and quickly; and a push turns the hand: it went where it was aimed so long before, s. */
export const AIM = { slow: 0.3, quick: 2.4, before: 0.24 } as const;
/** ... and with keys: slowly at first. */
export const KEYS = { slow: 0.16, more: 1.3, most: 1.2, pull: 1.15 } as const;
/** One step of the spin, of 1 in the middle to the edge of the white ball. */
export const SPIN = { step: 0.45, most: 0.9 } as const;
/** s: a shot from the cue's start to the ball; what it came to is looked at; and to see who has won. */
export const TIMES = { strike: 0.085, show: 1.1, over: 1.3, ready: 0.35 } as const;
