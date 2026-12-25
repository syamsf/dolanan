import { expect, it } from 'vitest';
import { isSplit } from '../../../src/games/bowling/split.ts';

const only = (...pins: number[]): boolean[] => Array.from({ length: 10 }, (_, i) => pins.includes(i + 1));

it.each([[[7, 10]], [[5, 7]], [[3, 10]], [[4, 6, 7, 10]], [[2, 7]], [[5, 10]]])('is a split: %j', (pins) => {
  expect(isSplit(only(...pins))).toBe(true);
});

it.each([[[]], [[10]], [[7, 8]], [[2, 4, 5]], [[3, 6, 10]], [[1, 7, 10]], [[2, 5, 8]], [[1, 2, 3, 4, 5, 6, 7, 8, 9, 10]]])('is none: %j', (pins) => {
  expect(isSplit(only(...pins))).toBe(false);
});
