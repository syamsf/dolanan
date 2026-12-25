import type { Difficulty } from '../../core/game.ts';
import { gaussian, type Rng } from '../../core/rng.ts';
import { LANE, LIMITS, SPOTS, type Throw } from './lane.ts';

/** How far the computer's throws are off, one standard deviation each, and how often its first ball is a curve. */
export interface Skill { place: number; angle: number; spin: number; speed: number; curve: number }

/** Average over 10 frames in simulation (npm run balance:bowling). */
export const BOWL_AI: Record<Difficulty, Skill> = {
  easy: { place: 0.055, angle: 0.022, spin: 1.5, speed: 0.5, curve: 0 },
  normal: { place: 0.032, angle: 0.0125, spin: 0.8, speed: 0.3, curve: 0.3 },
  hard: { place: 0.015, angle: 0.0068, spin: 0.4, speed: 0.15, curve: 0.7 },
};

/** The strike spots: a straight ball just beside the front pin, a curved one from the side into it. */
const STRAIGHT = { beside: 0.07, speed: 8 } as const;
const CURVE = { x: 0.22, spin: 12, speed: 7.5 } as const;
/** With several pins left, how far to go from the nearest one towards the others, at most, m. */
const TOWARDS = 0.05;

const clamp = (v: number, most: number): number => Math.min(most, Math.max(-most, v));
const off = (rng: Rng, spread: number): number => gaussian(rng) * spread;

/** The computer's throw at the pins `up`. */
export function aimAt(up: readonly boolean[], skill: Skill, rng: Rng): Throw {
  const t = plan(up, skill, rng);
  return {
    x: clamp(t.x + off(rng, skill.place), LIMITS.x),
    angle: clamp(t.angle + off(rng, skill.angle), LIMITS.angle),
    speed: Math.min(LIMITS.fastest, Math.max(LIMITS.slowest, t.speed + off(rng, skill.speed))),
    spin: clamp(t.spin + off(rng, skill.spin), LIMITS.spin),
  };
}

function plan(up: readonly boolean[], skill: Skill, rng: Rng): Throw {
  const side = rng() < 0.5 ? -1 : 1;
  const curved = rng() < skill.curve;
  const left = SPOTS.filter((_, i) => up[i]);
  const front = left[0];
  if (!front || left.length === SPOTS.length) {
    if (curved) return { x: side * CURVE.x, angle: 0, speed: CURVE.speed, spin: side * CURVE.spin };
    return { x: side * STRAIGHT.beside, angle: 0, speed: STRAIGHT.speed, spin: 0 };
  }
  const middle = left.reduce((sum, p) => sum + p.x, 0) / left.length;
  const to = front.x + clamp(middle - front.x, TOWARDS);
  // From near the middle, across the lane.
  const x = clamp(to * 0.6, LIMITS.x);
  return { x, angle: Math.atan2(to - x, LANE.head), speed: STRAIGHT.speed, spin: 0 };
}
