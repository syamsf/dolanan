import { expect, it } from 'vitest';
import { CHARMS, countAt, countRound, countSec, countShot } from '../../../src/games/shell/score.ts';

it('counts from left to right', () => {
  expect(countShot({ at: 'self', good: 0.4, spent: 2 }, CHARMS)).toEqual({ base: 50, mul: 3, steps: [{ charm: 'kendang', mul: 2 }, { charm: 'kelereng', add: 20 }], total: 350 });
  expect(countShot({ at: 'other', good: 0.6, spent: 0 }, CHARMS)).toEqual({ base: 50, mul: 2, steps: [{ charm: 'kentongan', mul: 2 }], total: 200 });
  expect(countShot({ at: 'other', good: 1, spent: 0 }, [])).toMatchObject({ mul: 1, total: 50 });
});
it('is not fooled by how a computer divides', () => {
  expect(countShot({ at: 'self', good: 1 - 2 / 3, spent: 0 }, []).mul).toBe(3);
});
it('shows it step by step, in no more than 2.5 s', () => {
  const c = countShot({ at: 'self', good: 0.4, spent: 2 }, CHARMS);
  expect(countAt(c, 0.1)).toEqual({ points: 50, mul: 3, done: 0, total: null });
  expect(countAt(c, 0.36)).toEqual({ points: 50, mul: 5, done: 1, total: null });
  expect(countAt(c, countSec(c))).toEqual({ points: 70, mul: 5, done: 2, total: 350 });
  const long = { ...c, steps: Array.from({ length: 12 }, () => c.steps[0]!) };
  expect(countSec(long)).toBeLessThanOrEqual(2.5);
  expect(countAt(long, 2.4).done).toBe(12);
});
it('gets quicker with each step', () => {
  const c = countShot({ at: 'self', good: 0.4, spent: 2 }, CHARMS);
  const long = { ...c, steps: Array.from({ length: 6 }, () => c.steps[0]!) };
  const when: number[] = [];
  for (let t = 0; t < 2.5; t += 0.001) if (countAt(long, t).done > when.length) when.push(t);
  const gaps = when.map((t, i) => t - (when[i - 1] ?? 0));
  for (let i = 1; i < gaps.length; i++) expect(gaps[i]!).toBeLessThanOrEqual(gaps[i - 1]! + 0.002);
});
it('takes from the points what a round cost, step by step, and nothing for a clean one', () => {
  const c = countRound({ won: false, pot: 1000, teas: 2, matches: 1 });
  expect(c).toEqual({ base: 1000, mul: 1, steps: [{ charm: 'lostRound', add: -60 }, { charm: 'teas', add: -14 }, { charm: 'matchesUsed', add: -3 }], total: 923 });
  expect(countAt(c, countSec(c))).toEqual({ points: 923, mul: 1, done: 3, total: 923 });
  expect(countRound({ won: true, pot: 940, teas: 0, matches: 0 })).toMatchObject({ steps: [], total: 940 });
});
