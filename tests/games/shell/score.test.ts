import { expect, it } from 'vitest';
import { countAt, countRound, countSec, countShot, type GoodShot } from '../../../src/games/shell/score.ts';
import { THREE } from './play.ts';

const shot = (o: Pick<GoodShot, 'at' | 'good' | 'spent'>): GoodShot => ({ used: 0, streak: 1, lastLamp: false, first: false, wins: false, gold: false, echoed: false, dare: null, ...o });

it('counts from left to right', () => {
  expect(countShot(shot({ at: 'self', good: 0.4, spent: 2 }), THREE)).toEqual({ base: 50, mul: 3, steps: [{ charm: 'kendang', mul: 2 }, { charm: 'kelereng', add: 20 }], total: 350 });
  expect(countShot(shot({ at: 'other', good: 0.6, spent: 0 }), THREE)).toEqual({ base: 50, mul: 2, steps: [{ charm: 'kentongan', mul: 2 }], total: 200 });
  expect(countShot(shot({ at: 'other', good: 1, spent: 0 }), [])).toMatchObject({ mul: 1, total: 50 });
});
it('is not fooled by how a computer divides', () => {
  expect(countShot(shot({ at: 'self', good: 1 - 2 / 3, spent: 0 }), []).mul).toBe(3);
});
it('shows it step by step, in no more than 2.5 s', () => {
  const c = countShot(shot({ at: 'self', good: 0.4, spent: 2 }), THREE);
  expect(countAt(c, 0.1)).toEqual({ points: 50, mul: 3, done: 0, total: null });
  expect(countAt(c, 0.36)).toEqual({ points: 50, mul: 5, done: 1, total: null });
  expect(countAt(c, countSec(c))).toEqual({ points: 70, mul: 5, done: 2, total: 350 });
  const long = { ...c, steps: Array.from({ length: 12 }, () => c.steps[0]!) };
  expect(countSec(long)).toBeLessThanOrEqual(2.5);
  expect(countAt(long, 2.4).done).toBe(12);
});
it('gets quicker with each step', () => {
  const c = countShot(shot({ at: 'self', good: 0.4, spent: 2 }), THREE);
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

it('gold at Dalang counts three times, twice after an echo, and a dare that is kept, before the charms', () => {
  const steps = (o: Partial<GoodShot>): unknown => countShot({ ...shot({ at: 'other', good: 1, spent: 1 }), ...o }, THREE).steps.map((s) => [s.charm, s.times ?? s.add ?? s.mul]);
  expect(steps({ gold: true, dare: 'bare' })).toEqual([['goldBonus', 3], ['dareBonus', 2], ['kentongan', 2], ['kelereng', 10]]);
  expect(steps({ gold: true, echoed: true })).toEqual([['goldBonus', 3], ['echoBonus', 2], ['kentongan', 2], ['kelereng', 10]]);
  expect(steps({ at: 'self', echoed: true })).toEqual([['echoBonus', 2], ['kendang', 2], ['kelereng', 10]]);
  expect(steps({ dare: 'self' }), 'that was another shot than was dared').toEqual([['kentongan', 2], ['kelereng', 10]]);
  expect(steps({ at: 'self', dare: 'self' })).toEqual([['dareBonus', 3], ['kendang', 2], ['kelereng', 10]]);
  expect(steps({ at: 'self', dare: 'bare' })).toEqual([['dareBonus', 2], ['kendang', 2], ['kelereng', 10]]);
  expect(countShot({ ...shot({ at: 'other', good: 0.5, spent: 0 }), gold: true, dare: 'bare' }, THREE).total).toBe(50 * (2 * 3 * 2 + 2));
});

it('no shot is worth more than nine times: whoever was sure and wrong gets no endless points', () => {
  for (const good of [0, 1e-12, 0.01]) expect(countShot(shot({ at: 'self', good, spent: 0 }), []).total).toBe(450);
  expect(countShot(shot({ at: 'self', good: 1 / 9, spent: 0 }), []).mul).toBe(9);
});
