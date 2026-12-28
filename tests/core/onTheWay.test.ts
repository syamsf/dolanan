import { expect, it } from 'vitest';
import { OnTheWay } from '../../src/core/onTheWay.ts';

it('says how long swings were on their way, how many came too late, and how long a round trip takes', () => {
  const o = new OnTheWay();
  for (let i = 0; i < 99; i++) o.swing(0.09, 0.25);
  o.swing(0.31, 0.25);
  for (let i = 0; i < 5; i++) o.trip(60);
  expect(o.text()).toBe('Swings: 100. On the way: 90 ms, 95% within 90 ms, longest 310 ms. Too late: 1 (1.0%). Round trip: 60 ms, 95% within 60 ms.');
});

it('goes by the middle, and by the 95th of a hundred', () => {
  const o = new OnTheWay();
  for (let i = 100; i >= 1; i--) { o.swing(i / 1000, 0.25); o.trip(2 * i); }
  expect(o.text()).toBe('Swings: 100. On the way: 50 ms, 95% within 95 ms, longest 100 ms. Too late: 0 (0.0%). Round trip: 100 ms, 95% within 190 ms.');
});

it('says nothing without swings', () => {
  const o = new OnTheWay();
  o.trip(60);
  expect(o.text()).toBe('');
});
