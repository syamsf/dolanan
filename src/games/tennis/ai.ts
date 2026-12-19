import type { ShotType } from '../../shared/protocol.ts';
import { gaussian, type Rng } from '../../core/rng.ts';
import type { Difficulty } from '../../core/types.ts';

export type { Difficulty } from '../../core/types.ts';

export interface AiSwingPlan {
  timingOffset: number;
  power: number;
  shot: ShotType;
}

/** `reaction`: seconds before an AI player starts moving to the ball; `speed`: its run speed, m/s. */
export const AI = {
  easy: { sigma: 0.12, power: [0.4, 0.6], aimProb: 0, lob: 0, slice: 0, reaction: 0.35, speed: 5.0 },
  normal: { sigma: 0.07, power: [0.5, 0.8], aimProb: 0.3, lob: 0.1, slice: 0.1, reaction: 0.22, speed: 5.8 },
  hard: { sigma: 0.035, power: [0.6, 0.95], aimProb: 0.7, lob: 0.15, slice: 0.2, reaction: 0.12, speed: 6.5 },
} as const;

/** Above this the shot model adds depth to non-perfect shots, so the AI would hit long. */
const MAX_POWER = 0.9;
const AIM_OFFSET = 0.1;
const ATTACK_BONUS = 0.15;

export function planAiSwing(d: Difficulty, rng: Rng, contactZ: number): AiSwingPlan {
  const c = AI[d];
  let intended = 0;
  if (rng() < c.aimProb) intended = rng() < 0.5 ? -AIM_OFFSET : AIM_OFFSET;
  const timingOffset = intended + gaussian(rng) * c.sigma;

  let power = c.power[0] + rng() * (c.power[1] - c.power[0]);
  if (d === 'hard' && Math.abs(contactZ) < 6) power += ATTACK_BONUS;
  power = Math.min(power, MAX_POWER);

  let shot: ShotType;
  if (rng() < c.lob) shot = 'lob';
  else if (rng() < c.slice) shot = 'slice';
  else shot = power >= 0.75 ? 'topspin' : 'flat';
  return { timingOffset, power, shot };
}

export function planAiServe(
  d: Difficulty,
  rng: Rng,
): { dtFromApex: number; power: number; delay: number } {
  const c = AI[d];
  const dtFromApex = gaussian(rng) * c.sigma;
  const power = Math.min(c.power[0] + rng() * (c.power[1] - c.power[0]), MAX_POWER);
  return { dtFromApex, power, delay: 0.8 };
}
