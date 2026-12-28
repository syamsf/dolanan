import { describe, expect, it } from 'vitest';
import { tell, type Say } from '../../src/core/lang.ts';
import { WORDS } from '../../src/core/words.ts';
import { best, bestLine, bestRun } from '../../src/host/best.ts';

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

describe('the best run', () => {
  const run = (points: number, night: number): { key: string; value: number }[] => [{ key: 'points', value: points }, { key: 'night', value: night }];
  it('keeps the most of each, and says when one of them is new', () => {
    const s = store();
    const say = (points: number, night: number): Say[] => bestRun(s, 'shell normal ann', run(points, night), 'normal');
    const line = (n: number, m: number): Say => ({ key: 'bestRun', parts: { l: 'normal', n, m } });
    expect(say(0, 0), 'nothing to be proud of').toEqual([]);
    expect(say(900, 1)).toEqual([{ key: 'newBest' }, line(900, 1)]);
    expect(say(900, 1)).toEqual([line(900, 1)]);
    expect(say(0, 3), 'lost in the fourth night').toEqual([{ key: 'newBest' }, line(900, 3)]);
    expect(say(4200, 2)).toEqual([{ key: 'newBest' }, line(4200, 3)]);
    expect(bestRun(s, 'shell hard ann', run(10, 0), 'hard')).toEqual([{ key: 'newBest' }, { key: 'bestRun', parts: { l: 'hard', n: 10, m: 0 } }]);
  });
  it('says nothing where nothing can be kept', () => {
    expect(bestRun(() => { throw new Error('closed'); }, 'ann', run(900, 1), 'normal')).toEqual([]);
    expect(bestRun(() => ({ getItem: () => null, setItem: () => { throw new Error('full'); } }), 'ann', run(900, 1), 'normal')).toEqual([]);
  });
  it('reads well in both languages', () => {
    const at = { key: 'bestRun', parts: { l: 'normal', n: 4200, m: 3 } };
    expect(tell(WORDS, at, 'en')).toBe('Your best on Normal: 4,200 points, nights won: 3');
    expect(tell(WORDS, { ...at, parts: { ...at.parts, l: 'hard' } }, 'id')).toBe('Rekormu di tingkat Sulit: 4.200 poin, malam yang dimenangkan: 3');
  });
});
