import { expect, it } from 'vitest';
import { frameDone, frames, marks, totalOf, type Frame } from '../../../src/games/bowling/scoring.ts';

const many = (n: number, ...balls: number[]): number[] => Array.from({ length: n }, () => balls).flat();
const last = (rolls: number[], count: number): Frame => frames(rolls, count).at(-1)!;

it('adds up whole games', () => {
  expect(totalOf(many(12, 10), 10)).toBe(300);
  expect(totalOf(many(7, 10), 5)).toBe(150);
  expect(totalOf(many(10, 9, 0), 10)).toBe(90);
  expect(totalOf([...many(10, 5, 5), 5], 10)).toBe(150);
});

it('a strike counts once the next two balls are known', () => {
  expect(frames([10], 10)).toEqual([{ balls: [10], total: null }]);
  expect(frames([10, 3], 10).map((f) => f.total)).toEqual([null, null]);
  expect(frames([10, 3, 4], 10).map((f) => f.total)).toEqual([17, 24]);
  expect(totalOf([3, 4, 10], 10)).toBe(7);
});

it('a spare counts once the next ball is known', () => {
  expect(frames([6, 4], 10)[0]!.total).toBeNull();
  expect(frames([6, 4, 5], 10).map((f) => f.total)).toEqual([15, null]);
});

it('knows when a frame is over', () => {
  expect(frameDone({ balls: [10], total: null }, false)).toBe(true);
  expect(frameDone({ balls: [10], total: null }, true)).toBe(false);
  expect(frameDone({ balls: [3], total: null }, false)).toBe(false);
  expect(frameDone({ balls: [3, 4], total: 7 }, true)).toBe(true);
  expect(frameDone({ balls: [3, 7], total: null }, true)).toBe(false);
  expect(frameDone({ balls: [10, 10], total: null }, true)).toBe(false);
  expect(frameDone({ balls: [10, 10, 10], total: 30 }, true)).toBe(true);
});

it('gives the last frame its bonus balls, in games of any length', () => {
  expect(last([1, 1, 1, 1, 10, 2, 3], 3)).toEqual({ balls: [10, 2, 3], total: 19 });
  expect(last([1, 1, 1, 1, 4, 6, 3], 3)).toEqual({ balls: [4, 6, 3], total: 17 });
});

it('writes strikes, spares and misses', () => {
  const m = (...balls: number[]): string[] => marks({ balls, total: null });
  expect(m(10)).toEqual(['X']);
  expect(m(10, 10, 10)).toEqual(['X', 'X', 'X']);
  expect(m(3, 7, 10)).toEqual(['3', '/', 'X']);
  expect(m(10, 3, 7)).toEqual(['X', '3', '/']);
  expect(m(10, 0, 10)).toEqual(['X', '\u2013', '/']);
  expect(m(0, 10)).toEqual(['\u2013', '/']);
  expect(m(3, 0)).toEqual(['3', '\u2013']);
});
