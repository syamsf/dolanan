import type { HitKind, Quality } from '../../core/game.ts';
import type { Rng } from '../../core/rng.ts';
import { v3, type Vec3 } from '../../core/vec.ts';

/** How a rally is won by setting the other side up: a stretched player can only lift a short lob, which gets smashed. */

export const OFF_BALANCE = {
  /** A run to the ball longer than this, m, puts a player off balance unless the timing is perfect. */
  run: 6,
  /** Returning a smash counts as this much more of a run, m. */
  smash: 3.5,
  /** The stumble lasts this long, s, and slows an AI player to this share of its speed. */
  stumble: 0.8,
  slow: 0.45,
  /**
   * The weak lob lands this far past the net, m, pulled in to this share of the hitter's x. A human's goes deeper, for time to
   * react to the smash, and in solo 2v2 deeper still, over the rival at the net. */
  depth: { human: [6.0, 7.5], pair: [8.5, 10.0], ai: [4.0, 5.5] },
  pull: 0.45,
} as const;

/**
 * A human's swing at a weak lob is a smash from this power up; softer, it is an ordinary shot. The phone's tilt
 * doesn't matter: in calibration a quarter of hard overhead swings read as a lob.
 */
export const SMASH_POWER = 0.35;

/** How hard a ball is to get to, as metres of running. A lob leaves time for any run, and a serve is placed for you. */
export const strain = (run: number, faced: string, kind: HitKind | undefined): number =>
  faced === 'serve' || faced === 'lob' ? 0 : run + (kind === 'smash' ? OFF_BALANCE.smash : 0);

/** The longest run, m, to a ball hit like this that doesn't stretch anyone. */
export const strainFree = (faced: string, kind: HitKind | undefined): number =>
  faced === 'serve' || faced === 'lob' ? Infinity : OFF_BALANCE.run - (kind === 'smash' ? OFF_BALANCE.smash : 0);

export const isOffBalance = (strained: number, quality: Quality): boolean => quality !== 'perfect' && strained > OFF_BALANCE.run;

/** Where a weak lob by `team` from `from` comes down: short and near the middle. */
export function weakTarget(from: Vec3, team: 0 | 1, by: keyof typeof OFF_BALANCE.depth, rng: Rng): Vec3 {
  const [near, far] = OFF_BALANCE.depth[by];
  const depth = near + rng() * (far - near);
  return v3(from.x * OFF_BALANCE.pull, 0, team === 0 ? -depth : depth);
}

/** Where a shot from `from` that never gets over the net comes down: at its foot, on the hitter's side. */
export const netTarget = (from: Vec3): Vec3 => v3(from.x * OFF_BALANCE.pull, 0, Math.sign(from.z) * 0.3);
