import type { Difficulty } from '../../core/game.ts';
import type { Skill } from './ai.ts';

/**
 * The challenge: opponents in a row for one player, each with a way of fighting of their own, and something that beats it. Whoever is knocked
 * into the water makes room for the next one; the player has some hearts, and each fall costs one. They are named after toys and games.
 */
export interface Rival {
  name: string;
  /** What to know about them, on their card. */
  says: string;
  color: string;
  /** How often they have to fall. */
  falls: number;
  /** On Normal. */
  skill: Skill;
  /** From their first fall on, and what is said then. */
  then?: { skill: Skill; text: string; note: string };
}

/** How often the player may fall, the last time included. */
export const HEARTS = 3;

export const RIVALS: readonly Rival[] = [
  {
    name: 'Bekel', says: 'New here, and in no hurry. Swing along the sword.', color: '#2fa866', falls: 1,
    skill: { warn: 1.2, sees: 0.5, holds: [1.6, 2.8], learns: 0, quick: 0.7, attacks: 0.35, strength: 0.7, answers: 0.6, feints: 0, doubles: 0 },
  },
  {
    name: 'Dakon', says: 'Mostly guards, and learns your favourite swing. Vary it.', color: '#7d55d9', falls: 1,
    skill: { warn: 0.95, sees: 0.75, holds: [1, 1.9], learns: 0.4, quick: 0.65, attacks: 0.25, strength: 0.5, answers: 0.4, feints: 0, doubles: 0, reads: 0.3 },
  },
  {
    name: 'Egrang', says: 'Slow, but hits very hard. Block, then take your time to hit.', color: '#0f9aa8', falls: 1,
    skill: { warn: 1.05, sees: 0.85, holds: [1.1, 2], learns: 0.3, quick: 0.8, attacks: 0.6, strength: 1, answers: 0.5, feints: 0, doubles: 0, reads: 0.2, heavy: 1.35, dazed: 1.5 },
  },
  {
    name: 'Gasing', says: 'Three quick cuts, then out of breath. That is your moment.', color: '#e0458c', falls: 1,
    skill: { warn: 0.7, sees: 0.8, holds: [0.7, 1.3], learns: 0.3, quick: 0.48, attacks: 0.95, strength: 0.85, answers: 0.5, feints: 0, doubles: 0, reads: 0.4, series: 3, breath: 1.5 },
  },
  {
    name: 'Layang', says: 'Cuts turn on their way. Wait until you are sure.', color: '#4b9ff0', falls: 1,
    skill: { warn: 0.85, sees: 0.85, holds: [0.8, 1.6], learns: 0.5, quick: 0.55, attacks: 0.65, strength: 0.9, answers: 0.8, feints: 0.65, doubles: 0.3, reads: 0.5 },
  },
  {
    name: 'Dalang', says: 'The champion. Has to fall twice.', color: '#2c2a3d', falls: 2,
    skill: { warn: 0.75, sees: 0.9, holds: [0.7, 1.4], learns: 0.7, quick: 0.5, attacks: 0.55, strength: 0.8, answers: 0.9, feints: 0.3, doubles: 0.3, reads: 0.55 },
    then: {
      skill: { warn: 0.7, sees: 0.95, holds: [0.6, 1.2], learns: 0.8, quick: 0.48, attacks: 0.65, strength: 0.85, answers: 0.9, feints: 0.4, doubles: 0, reads: 0.6, series: 2, breath: 1 },
      text: 'NOW IT GETS SERIOUS', note: 'No more lines: read the sword',
    },
  },
];

/** What the level makes of them. No warning gets shorter than `least`, s: that could not be blocked. */
const LEVEL: Record<Difficulty, { slower: number; sees: number; feints: number; reads: number; strength: number }> = {
  easy: { slower: 1.25, sees: -0.2, feints: 0.5, reads: 0.5, strength: 0.7 },
  normal: { slower: 1, sees: 0, feints: 1, reads: 1, strength: 1 },
  hard: { slower: 0.88, sees: 0.05, feints: 1.2, reads: 1.15, strength: 1 },
};
const LEAST = 0.42;

/** How opponent `no`, from 0, fights once they have fallen `falls` times. */
export function rivalSkill(no: number, falls: number, level: Difficulty): Skill {
  const { skill, then } = RIVALS[no]!;
  const own = falls > 0 && then ? then.skill : skill;
  const { slower, sees, feints, reads, strength } = LEVEL[level];
  const warned = (sec: number): number => Math.max(LEAST, sec * slower);
  return {
    ...own, warn: warned(own.warn), quick: warned(own.quick), holds: [own.holds[0] * slower, own.holds[1] * slower],
    sees: Math.min(1, own.sees + sees), feints: Math.min(1, own.feints * feints),
    reads: Math.min(1, (own.reads ?? 0) * reads), strength: own.strength * strength,
  };
}
