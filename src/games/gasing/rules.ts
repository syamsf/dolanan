import type { ClipTime } from '../../core/stage/puppet.ts';
import type { Difficulty } from '../../core/types.ts';

export type Kind = 'heavy' | 'wide' | 'light';
export const KINDS: readonly Kind[] = ['heavy', 'wide', 'light'];
/** `lasts`, `dash`, `push`, `tough`: against 1; `size`: m. */
export const KIND: Readonly<Record<Kind, { name: string; what: string; mass: number; lasts: number; dash: number; push: number; tough: number; size: number }>> = {
  heavy: { name: 'Heavy', what: 'Hard to push. Special: an earthquake', mass: 1.5, lasts: 0.92, dash: 0.88, push: 0.84, tough: 1.3, size: 0.2 },
  wide: { name: 'Wide', what: 'Spins longest. Special: a whirlwind', mass: 1.05, lasts: 1.32, dash: 0.92, push: 0.95, tough: 1, size: 0.23 },
  light: { name: 'Light', what: 'Quick lunges. Special: lightning', mass: 0.78, lasts: 0.95, dash: 1.32, push: 1.28, tough: 0.8, size: 0.17 },
};
export type Charm = 'nail' | 'rubber' | 'thorns' | 'feather' | 'magnet' | 'second' | 'anchor' | 'ember';
export const CHARMS: Readonly<Record<Charm, { name: string; what: string }>> = {
  nail: { name: 'Iron tip', what: 'Spins a quarter longer' },
  rubber: { name: 'Rubber rim', what: 'Cracks less' },
  thorns: { name: 'Thorns', what: 'Your hits crack more' },
  feather: { name: 'Feather', what: 'Lunge twice as often' },
  magnet: { name: 'Magnet', what: 'Rides the rail longer' },
  second: { name: 'Second wind', what: 'Spins up again, once a round' },
  anchor: { name: 'Anchor', what: 'Harder to push' },
  ember: { name: 'Ember', what: 'Fury fills faster' },
};
export const ALL_CHARMS = Object.keys(CHARMS) as Charm[];

/**
 * The bowl. `r`: how wide, and `rail`: where its rail runs, m. `wind`: how long there is to wind, `beat`: how often the ring closes then, `window`: how far from it a
 * throw is worth something, `late`: when it goes by itself, `air`: how long it flies, `lasts`: how long the best one spins, s. `gap`: half as wide as one in the rim, rad.
 */
export const G = { r: 1.78, rail: 1.5, wind: 3.6, beat: 1.1, window: 0.32, late: 3.4, air: 0.6, lasts: 56, push: 3.3, slope: 2.5, drag: 0.6, dash: 2.7, again: 0.95, ride: 4.6, gap: 0.27 } as const;
/** How many small circles with the hand wind the whole string, and how much of it a key does. */
export const WINDING = { circles: 6, key: 0.085 } as const;
/** Three gaps in the rim: whoever slides through one is out. */
export const GAPS = [Math.PI / 2, Math.PI / 2 + 2.0944, Math.PI / 2 - 2.0944] as const;
/** Where the four stand. */
export const HOMES = [[-0.85, -2.62], [0.85, -2.62], [-2.5, -1.35], [2.5, -1.35]] as const;
/** How high the bowl is so far from its middle, m. */
export const bowl = (r: number): number => 0.02 + 0.2 * Math.min(1.15, r / G.r) ** 2.4;
/** Points: out through a gap, the same by one straight off the rail, burst, and the last one spinning. */
export const POINTS = { gap: 2, rail: 3, burst: 2, last: 2 } as const;
/** How good the hand of the computer is, 0..1, and each a little different. */
export const LEVELS: Readonly<Record<Difficulty, number>> = { easy: 0.22, normal: 0.56, hard: 0.9 };
export const EACH = [0.04, 0.06, -0.07, 0] as const;
/** How a phone steers: turned so far from where it was, rad, is all the way; and a hand quicker than that, deg/s, is not steering. */
export const STEER = { full: 0.34, quick: 170 } as const;
/** s: to choose a top or a charm, and to look at who won a round. */
export const TIMES = { choose: 12, point: 2.3 } as const;
export const CLIPS = { throw: { from: -0.5, wait: -0.12, to: 0.6 } } satisfies Record<string, ClipTime>;
