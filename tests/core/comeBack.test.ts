import { expect, it } from 'vitest';
import { ComeBack } from '../../src/core/comeBack.ts';

it('counts down three seconds, and can begin again before it is over', () => {
  const c = new ComeBack();
  expect(c.left(0), 'nothing has begun').toBe(0);
  c.begin(1000);
  expect([1000, 1999, 2001, 3500, 3999, 4000, 9000].map((t) => c.left(t))).toEqual([3, 3, 2, 1, 1, 0, 0]);
  c.begin(5000);
  c.begin(7000);
  expect([7000, 9500, 10_000].map((t) => c.left(t))).toEqual([3, 1, 0]);
});
