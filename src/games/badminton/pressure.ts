import type { Quality } from '../../core/game.ts';
import type { Rng } from '../../core/rng.ts';
import { v3, type Vec3 } from '../../core/vec.ts';
import { HEIGHT } from './shots.ts';

/** How a rally is won by setting the other side up: weak shots from stretched players, and drop shots. */

export const OFF_BALANCE = {
  /** A run to the shuttle longer than this, m, puts a player off balance unless the timing is perfect. */
  run: 2.9,
  /** Returning a smash counts as this much more of a run, m. */
  smash: 1.1,
  /** The stumble lasts this long, s, and slows an AI player to this share of its speed. */
  stumble: 0.8,
  slow: 0.45,
  /**
   * The weak shot lands this far past the net, m, pulled in to this share of the hitter's x. A human's goes
   * deeper: smashed from close to the net, the shuttle was back in 0.25 s, too fast for anyone to react to.
   */
  depth: { human: [5.2, 6.0], ai: [2.7, 3.5] },
  pull: 0.45,
} as const;

export const DROPS = {
  /** A swing from above weaker than this is a drop without the button. */
  gentle: 0.35,
  /** An AI fooled by a drop from high up sets off this much later, s. */
  delay: 0.55,
  /** After this many drops by the other side in one rally, an AI waits this far from the net, m. */
  wary: 2,
  depth: 2.6,
} as const;

export const strain = (run: number, afterSmash: boolean): number => run + (afterSmash ? OFF_BALANCE.smash : 0);

export const isOffBalance = (strained: number, quality: Quality): boolean => quality !== 'perfect' && strained > OFF_BALANCE.run;

/** Where a weak shot by `team` from `from` comes down: short and near the middle, easy to hit from above. */
export function weakTarget(from: Vec3, team: 0 | 1, by: 'human' | 'ai', rng: Rng): Vec3 {
  const [near, far] = OFF_BALANCE.depth[by];
  const depth = near + rng() * (far - near);
  return v3(from.x * OFF_BALANCE.pull, 0, team === 0 ? -depth : depth);
}

/** Whether a human's swing is a drop: the button was held, or it was a gentle one from above. */
export const isDropSwing = (button: boolean, power: number, contactY: number): boolean =>
  button || (power < DROPS.gentle && contactY >= HEIGHT.smashMin);
