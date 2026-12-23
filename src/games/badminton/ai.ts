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
  /** chance of playing a high shuttle as a drop instead */
  fake: number;
  /** chance of smashing a weak, off-balance shot */
  punish: number;
  /** chance of falling for a drop played from high up */
  fooled: number;
  /** chance of driving a shuttle met between hip and head flat and fast; otherwise it goes up high */
  drive: number;
  /** chance of a short serve */
  serveShort: number;
}

/**
 * Normal is meant to be an even match for someone new to the game, Hard for someone quick and steady: measure a
 * change with `npm run balance`. The first recorded player needed 0.73 s to answer a shot, and a drive arrives in 0.5 s.
 */
export const B_AI: Record<Difficulty, BAiProfile> = {
  easy: { sigma: 0.22, power: [0.4, 0.65], reaction: 0.35, speed: 5.0, smash: 0.1, fake: 0.05, punish: 0.4, fooled: 0.8, drive: 0.1, serveShort: 0 },
  normal: { sigma: 0.18, power: [0.5, 0.85], reaction: 0.28, speed: 5.1, smash: 0.2, fake: 0.12, punish: 0.7, fooled: 0.55, drive: 0.25, serveShort: 0.5 },
  hard: { sigma: 0.05, power: [0.6, 0.95], reaction: 0.12, speed: 6.0, smash: 0.85, fake: 0.1, punish: 0.95, fooled: 0.25, drive: 0.75, serveShort: 0.7 },
};

/** Closer to the net than this, m, and below its tape, a flat shot can't get over: lift it or play it softly. */
const TIGHT = { depth: 1.6, height: 1.7 } as const;

/** Chance of a drop from between hip and head. */
const DROP_MID = 0.25;

/** `depth`: how far from the net the shuttle is met, m. `weak`: it comes from an off-balance opponent. */
export function planAiShot(
  d: Difficulty,
  rng: Rng,
  contactY: number,
  depth: number,
  weak = false,
): { timingOffset: number; power: number; shot: BShot } {
  const prof = B_AI[d];
  const timingOffset = gaussian(rng) * prof.sigma;
  const power = prof.power[0] + rng() * (prof.power[1] - prof.power[0]);
  let shot: BShot;
  if (contactY >= 2.0) {
    const k = rng();
    const smash = weak ? prof.punish : prof.smash;
    shot = k < smash ? 'smash' : weak || k < smash + prof.fake ? 'drop' : 'clear';
  }
  else if (depth < TIGHT.depth && contactY < TIGHT.height) shot = rng() < 0.35 ? 'drop' : 'lift';
  else if (contactY >= 1.0) {
    const k = rng();
    shot = k < DROP_MID ? 'drop' : k < DROP_MID + prof.drive ? 'drive' : 'lift';
  }
  else shot = rng() < 0.35 ? 'drop' : 'lift';
  return { timingOffset, power, shot };
}

export function planAiServe(d: Difficulty, rng: Rng): 'serveShort' | 'serveLong' {
  return rng() < B_AI[d].serveShort ? 'serveShort' : 'serveLong';
}
