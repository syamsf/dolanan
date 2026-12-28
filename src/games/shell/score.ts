import type { Dare } from './dares.ts';
import { HOLDS } from './rules.ts';
import { effects, type Charm, type CharmId, type Does } from './charms.ts';

/** What takes points away at the end of a round. */
export type CostId = 'lostRound' | 'teas' | 'matchesUsed';
/** What gives points when a round of a run was won. */
export type GainId = 'roundWon' | 'lampsLit' | 'doubled';
/** What a shot is worth besides the charms, and before them. */
export type BonusId = 'goldBonus' | 'echoBonus' | 'dareBonus';
export interface Step extends Does { charm: CharmId | CostId | GainId | BonusId }
export interface Count { base: number; mul: number; steps: Step[]; total: number }
export interface GoodShot {
  at: 'self' | 'other';
  /** the chance that it went well */
  good: number;
  /** shells on the table before it */
  spent: number;
  /** things used in this turn */
  used: number;
  /** so many in a row went well, this one too */
  streak: number;
  /** the player has one lamp left */
  lastLamp: boolean;
  /** the first shot of a load */
  first: boolean;
  /** it ended the round */
  wins: boolean;
  /** with a gold shell */
  gold: boolean;
  /** the shell after an echo */
  echoed: boolean;
  /** the dare that was taken and is still kept */
  dare: Dare | null;
}

/** What a match begins with. */
export const START = 1000;
const COST: Record<CostId, number> = { lostRound: 60, teas: 7, matchesUsed: 3 };
const BASE = 50;
const GOLD = 3;
const ECHO = 2;
const DARED: Record<Dare, number> = { self: 3, bare: 2 };
const ROUND_WON = 200;
const LAMP_LIT = 100;
/** When the first step is shown, s; each next one so much sooner, but never closer than `least`. */
const FIRST = 0.35;
const SOONER = 0.055;
const LEAST = 0.12;
/** The two numbers meet so long after the last step, and stay so long, a big one longer. */
const MEET = 0.12;
const STAY = 0.5;
const BIG = 1000;
const MOST = 2.5;

const upTo = (c: Count, steps: number): { points: number; mul: number } => {
  let [points, mul] = [c.base, c.mul];
  for (const s of c.steps.slice(0, steps)) {
    points += s.add ?? 0;
    mul = (mul + (s.mul ?? 0)) * (s.times ?? 1);
  }
  return { points, mul };
};

/** What a shot that went well is worth: 50 times how daring it was, then gold, an echo and a dare, then the charms from left to right. */
export const countShot = (s: GoodShot, charms: readonly Charm[]): Count => counted(BASE, daring(s.good), [...bonus(s), ...effects(s, charms)]);
function bonus({ at, gold, echoed, dare }: GoodShot): Step[] {
  return [
    ...(gold && at === 'other' ? [{ charm: 'goldBonus', times: GOLD } as const] : []),
    ...(echoed ? [{ charm: 'echoBonus', times: ECHO } as const] : []),
    ...(dare === 'bare' || (dare === 'self' && at === 'self') ? [{ charm: 'dareBonus', times: DARED[dare] } as const] : []),
  ];
}
/** How many times a shot counts that goes well with this chance. Whoever counted wrong may have been sure that it does not: with nine shells nothing is less likely than one in nine. */
export const daring = (good: number): number => Math.ceil(1 / Math.max(good, 1 / HOLDS) - 1e-9);
function counted(base: number, mul: number, steps: Step[]): Count {
  const c: Count = { base, mul, steps, total: 0 };
  const all = upTo(c, steps.length);
  return { ...c, total: all.points * all.mul };
}

/** What a round won in a run brings to the pot, and then `double` all of it. */
export const countWon = (o: { pot: number; lamps: number; double: boolean }): Count => counted(o.pot, 1, [
  { charm: 'roundWon', add: ROUND_WON },
  ...(o.lamps > 0 ? [{ charm: 'lampsLit', add: LAMP_LIT * o.lamps } as const] : []),
  ...(o.double ? [{ charm: 'doubled', times: 2 } as const] : []),
]);

/** What is left of the points after a round, which is worth nothing in itself. */
export function countRound(o: { won: boolean; pot: number; teas: number; matches: number }): Count {
  const cost = (charm: CostId, n: number): Step[] => (n > 0 ? [{ charm, add: -COST[charm] * n }] : []);
  return counted(o.pot, 1, [...cost('lostRound', o.won ? 0 : 1), ...cost('teas', o.teas), ...cost('matchesUsed', o.matches)]);
}

/** When each step is shown, when the numbers meet, and when it is over, s. */
function timesOf(c: Count): { steps: number[]; meet: number; end: number } {
  let t = 0;
  const steps = c.steps.map((_, i) => (t += Math.max(LEAST, FIRST - SOONER * i)));
  const meet = (steps.at(-1) ?? FIRST) + MEET;
  const end = meet + STAY + 0.5 * Math.min(1, c.total / BIG);
  const k = Math.min(1, MOST / end);
  return { steps: steps.map((s) => s * k), meet: meet * k, end: Math.min(MOST, end) };
}

export const countSec = (c: Count): number => timesOf(c).end;

/** What is to be seen `t` s into it. `done`: steps shown; `total`: null until the two numbers meet. */
export function countAt(c: Count, t: number): { points: number; mul: number; done: number; total: number | null } {
  const { steps, meet } = timesOf(c);
  const done = steps.filter((at) => t >= at).length;
  return { ...upTo(c, done), done, total: t >= meet ? c.total : null };
}
