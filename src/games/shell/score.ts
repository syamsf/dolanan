export type CharmId = 'kendang' | 'kentongan' | 'kelereng';
export const CHARMS: readonly CharmId[] = ['kendang', 'kentongan', 'kelereng'];
export interface Step { charm: CharmId; add?: number; mul?: number }
export interface Count { base: number; mul: number; steps: Step[]; total: number }
export interface GoodShot {
  at: 'self' | 'other';
  /** the chance that it went well */
  good: number;
  /** shells on the table before it */
  spent: number;
}

const BASE = 50;
/** When the first step is shown, s; each next one so much sooner, but never closer than `least`. */
const FIRST = 0.35;
const SOONER = 0.055;
const LEAST = 0.12;
/** The two numbers meet so long after the last step, and stay so long, a big one longer. */
const MEET = 0.12;
const STAY = 0.5;
const BIG = 1000;
const MOST = 2.5;

const EFFECT: Record<CharmId, (s: GoodShot) => Omit<Step, 'charm'> | null> = {
  kendang: (s) => (s.at === 'self' ? { mul: 2 } : null),
  kentongan: (s) => (s.at === 'other' ? { mul: 2 } : null),
  kelereng: (s) => (s.spent > 0 ? { add: 10 * s.spent } : null),
};

const upTo = (c: Count, steps: number): { points: number; mul: number } => {
  const done = c.steps.slice(0, steps);
  return { points: done.reduce((n, s) => n + (s.add ?? 0), c.base), mul: done.reduce((n, s) => n + (s.mul ?? 0), c.mul) };
};

/** What a shot that went well is worth: 50 times how daring it was, then the charms from left to right. */
export function countShot(s: GoodShot, charms: readonly CharmId[]): Count {
  const steps = charms.flatMap((charm) => {
    const does = EFFECT[charm](s);
    return does ? [{ charm, ...does }] : [];
  });
  const c: Count = { base: BASE, mul: Math.ceil(1 / s.good - 1e-9), steps, total: 0 };
  const { points, mul } = upTo(c, steps.length);
  return { ...c, total: points * mul };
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
