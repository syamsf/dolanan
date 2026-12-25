import type { Difficulty } from '../../core/game.ts';
import type { Rng } from '../../core/rng.ts';
import { facing, judge, lineOf, snap } from './rules.ts';

/**
 * How the computer fights. `warn`: how long it winds up before a cut, s. `sees`: how often it cuts where the guard is open.
 * `holds`: how long it keeps a guard, s. `learns`: how often it guards against the swing the other one likes best.
 * `quick`: the warning of a cut at someone who is stunned or keeps swinging, s.
 * `attacks`: how often a guard is followed by a cut, not by another guard. `strength`: of its cuts, 0..1.
 * `answers`: how often it cuts at someone whom it has just blocked. `feints`: how often a cut turns into another one on its way.
 * `doubles`: how often a second, quick cut follows one that got through.
 * Only in the challenge: `series`: it attacks with so many cuts in a row, and is then out of `breath` for so long, s, unless one is stopped;
 * `reads`: how often it sees a swing coming and turns its guard into it; `heavy`: its hits push so many times as far; `dazed`: being blocked stuns it for so many times as long.
 */
export interface Skill {
  warn: number; sees: number; holds: readonly [number, number]; learns: number; quick: number; attacks: number; strength: number;
  answers: number; feints: number; doubles: number; reads?: number; series?: number; breath?: number; heavy?: number; dazed?: number;
}

/**
 * A pretend player like the one in the recordings of 2026-12-25 beats these levels in about 76, 55 and 25 of 100 matches
 * (npm run balance:sword). `warn`, `sees` and `holds` are from the design; the rest was fitted.
 */
export const SWORD_AI: Record<Difficulty, Skill> = {
  easy: { warn: 1.2, sees: 0.5, holds: [1.6, 2.8], learns: 0, quick: 0.65, attacks: 0.35, strength: 1, answers: 1, feints: 0, doubles: 0 },
  normal: { warn: 0.9, sees: 0.75, holds: [1.1, 2.2], learns: 0.5, quick: 0.6, attacks: 0.3, strength: 1, answers: 1, feints: 0.2, doubles: 0.25 },
  hard: { warn: 0.65, sees: 0.9, holds: [0.7, 1.5], learns: 0.5, quick: 0.45, attacks: 0.6, strength: 0.55, answers: 0.8, feints: 0.3, doubles: 0.4 },
};

const LINES = [0, 45, 90, 135] as const;
/** The ways it cuts, as it sees them: down, down to either side, and across. */
const SLANT = Math.SQRT1_2;
export const CUTS = [{ x: 0, y: -1 }, { x: SLANT, y: -SLANT }, { x: -SLANT, y: -SLANT }, { x: 1, y: 0 }, { x: -1, y: 0 }] as const;
/** So many of the last swings must be alike to be a habit. */
const HABIT = 3;

/** The line of its next guard. `habit`: the lines of the other one's last swings, as they see them. */
export function nextGuard(now: number, habit: readonly number[], skill: Skill, rng: Rng): number {
  const liked = LINES.find((l) => habit.filter((h) => snap(h) === l).length >= HABIT);
  const answer = liked === undefined ? null : (facing(liked) + 90) % 180;
  const roll = rng();
  if (answer !== null && answer !== now && roll < skill.learns) return answer;
  const others = LINES.filter((l) => l !== now);
  return others[Math.floor(rng() * others.length)]!;
}

/** The way of its next cut. `guard`: the other one's, as they hold it, or null for none. */
export function nextCut(guard: number | null, skill: Skill, rng: Rng): { x: number; y: number } {
  const open = CUTS.filter((c) => judge(lineOf(c.x, c.y), guard === null ? null : facing(guard)) === 'hit');
  const from = rng() < skill.sees && open.length > 0 ? open : CUTS;
  return from[Math.floor(rng() * from.length)]!;
}

/** The way a cut goes on that began as another one: to be stopped by another guard, and past the one it sees, if there is such a way. */
export function turnedCut(from: { x: number; y: number }, guard: number | null, rng: Rng): { x: number; y: number } {
  const others = CUTS.filter((c) => coverFor(c) !== coverFor(from));
  const open = others.filter((c) => judge(lineOf(c.x, c.y), guard === null ? null : facing(guard)) === 'hit');
  const ways = open.length > 0 ? open : others;
  return ways[Math.floor(rng() * ways.length)]!;
}

/** How the one opposite must hold their sword to stop a cut, as they see it. */
export const coverFor = (cut: { x: number; y: number }): number => (facing(snap(lineOf(cut.x, cut.y))) + 90) % 180;
