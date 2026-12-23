import { gaussian, type Rng } from '../../core/rng.ts';
import type { Difficulty } from '../../core/game.ts';
import type { BShot } from './shots.ts';

export interface BAiProfile {
  /** timing error sigma, s */
  sigma: number;
  power: [number, number];
  /** reaction delay before moving, s */
  reaction: number;
  /** run speed, m/s */
  speed: number;
  /** chance of smashing a high shuttle */
  smash: number;
}

/** Normal is meant to be an even match for an average player: measure a change with `npm run balance`. */
export const B_AI: Record<Difficulty, BAiProfile> = {
  easy: { sigma: 0.12, power: [0.4, 0.65], reaction: 0.35, speed: 5.0, smash: 0.2 },
  normal: { sigma: 0.085, power: [0.5, 0.85], reaction: 0.28, speed: 5.3, smash: 0.4 },
  hard: { sigma: 0.035, power: [0.6, 0.95], reaction: 0.12, speed: 6.0, smash: 0.85 },
};

export function planAiShot(
  d: Difficulty,
  rng: Rng,
  contactY: number,
): { timingOffset: number; power: number; shot: BShot } {
  const prof = B_AI[d];
  const timingOffset = gaussian(rng) * prof.sigma;
  const power = prof.power[0] + rng() * (prof.power[1] - prof.power[0]);
  let shot: BShot;
  if (contactY >= 2.0) shot = rng() < prof.smash ? 'smash' : 'clear';
  else if (contactY >= 1.0) shot = rng() < 0.25 ? 'drop' : 'drive';
  else shot = rng() < 0.35 ? 'drop' : 'lift';
  return { timingOffset, power, shot };
}

export function planAiServe(d: Difficulty, rng: Rng): 'serveShort' | 'serveLong' {
  const shortChance = d === 'easy' ? 0 : d === 'normal' ? 0.5 : 0.7;
  return rng() < shortChance ? 'serveShort' : 'serveLong';
}
