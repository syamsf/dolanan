import { expect, it } from 'vitest';
import { appAtLeast } from '../../src/shared/appVersion.ts';

it('knows an app that is new enough, and takes one that does not say for an old one', () => {
  expect(['1.24', '1.24.1', '1.30', '2.0', '10.1'].map((a) => appAtLeast(a, 1, 24))).toEqual([true, true, true, true, true]);
  expect([undefined, '', '1.23', '1.3', '0.99', 'unknown'].map((a) => appAtLeast(a, 1, 24))).toEqual([false, false, false, false, false, false]);
});
