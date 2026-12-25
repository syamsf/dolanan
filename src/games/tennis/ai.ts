import type { ShotType } from '../../shared/protocol.ts';
import { gaussian, type Rng } from '../../core/rng.ts';
import type { Difficulty } from '../../core/types.ts';

export type { Difficulty } from '../../core/types.ts';

export interface AiSwingPlan {
  timingOffset: number;
  power: number;
  shot: ShotType;
  smash: boolean;
}

/** `reaction`: seconds before an AI player starts moving to the ball, `serveReaction` to a serve, which it is waiting for; `speed`: its run speed, m/s;
 * `punish`: chance of smashing a weak lob.
 * Normal is meant to be an even match for the people of the stored matches: measure a change with
 * `npm run balance -- tennis normal usual`, and also for tennis2v2. */
export const AI = {
  easy: { sigma: 0.19, power: [0.4, 0.6], aimProb: 0, lob: 0, slice: 0, reaction: 0.35, serveReaction: 0.05, speed: 5.0, punish: 0.3 },
  normal: { sigma: 0.09, power: [0.5, 0.8], aimProb: 0.4, lob: 0.1, slice: 0.1, reaction: 0.28, serveReaction: 0.12, speed: 5.5, punish: 0.85 },
  hard: { sigma: 0.05, power: [0.6, 0.95], aimProb: 0.6, lob: 0.15, slice: 0.2, reaction: 0.12, serveReaction: 0.12, speed: 6.1, punish: 0.95 },
} as const;

/** Above this the shot model adds depth to non-perfect shots, so the AI would hit long. */
const MAX_POWER = 0.9;
const AIM_OFFSET = 0.1;
const ATTACK_BONUS = 0.15;

/** `weak`: it plays a weak lob. `stretched`: it only just gets there, so it goes for clean timing and doesn't aim. */
export function planAiSwing(d: Difficulty, rng: Rng, contactZ: number, weak = false, stretched = false): AiSwingPlan {
  const c = AI[d];
  let intended = 0;
  if (!stretched && rng() < c.aimProb) intended = rng() < 0.5 ? -AIM_OFFSET : AIM_OFFSET;
  const timingOffset = intended + gaussian(rng) * c.sigma;

  let power = c.power[0] + rng() * (c.power[1] - c.power[0]);
  if (d === 'hard' && Math.abs(contactZ) < 6) power += ATTACK_BONUS;
  power = Math.min(power, MAX_POWER);

  let shot: ShotType;
  if (rng() < c.lob) shot = 'lob';
  else if (rng() < c.slice) shot = 'slice';
  else shot = power >= 0.75 ? 'topspin' : 'flat';
  return { timingOffset, power, shot, smash: weak && rng() < c.punish };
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
