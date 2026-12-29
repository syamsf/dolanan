import { expect, it } from 'vitest';
import { Purses } from '../../server/purse.ts';

it('lets each address spend what it has saved up, and then so much a second', () => {
  let now = 0;
  const p = new Purses({ perSecond: 2, saved: 10 }, () => now);
  expect([p.spend('a', 6), p.spend('a', 6), p.spend('a', 4), p.spend('a', 1), p.spend('b', 10)], 'what is refused costs nothing').toEqual([true, false, true, false, true]);
  now = 1000;
  expect([p.spend('a', 3), p.spend('a', 2)]).toEqual([false, true]);
  now = 100_000;
  expect([p.spend('a', 11), p.spend('a', 10)]).toEqual([false, true]);
});

it('forgets those who have all of it again', () => {
  let now = 0;
  const p = new Purses({ perSecond: 1, saved: 1 }, () => now);
  for (let i = 0; i < 5000; i++) { now += 10; p.spend(`a${i}`, 1); }
  expect(p.size).toBeLessThan(2500);
});
