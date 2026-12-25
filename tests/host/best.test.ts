import { expect, it } from 'vitest';
import { best, bestLine } from '../../src/host/best.ts';

const store = (): (() => Pick<Storage, 'getItem' | 'setItem'>) => {
  const kept = new Map<string, string>();
  return () => ({ getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => void kept.set(k, v) });
};

it('keeps the best of each one, and tells the best before', () => {
  const s = store();
  expect([best(s, 'ann', 2), best(s, 'ann', 1), best(s, 'ben', 5), best(s, 'ann', 4), best(s, 'ann', 0)]).toEqual([null, 2, null, 2, 4]);
});
it('does without a store that is closed or broken', () => {
  expect(best(() => { throw new Error('closed'); }, 'ann', 2)).toBeNull();
  expect(best(() => ({ getItem: () => '{"a":1}', setItem: () => {} }), 'ann', 2)).toBeNull();
  expect(best(() => ({ getItem: () => '[["ann","x"],3,["ann",3]]', setItem: () => {} }), 'ann', 2)).toBe(3);
});
it('says how it was', () => {
  const of = 6;
  expect(bestLine({ done: 3, of }, null, 'Normal')).toBe('Your first try on Normal. Beat it!');
  expect(bestLine({ done: 0, of }, null, 'Normal')).toBe('');
  expect(bestLine({ done: 4, of }, 3, 'Normal')).toBe('A new best on Normal! Before: 3 of 6');
  expect(bestLine({ done: 3, of }, 3, 'Easy')).toBe('Your best on Easy: 3 of 6');
});
