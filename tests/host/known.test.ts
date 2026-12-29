import { expect, it } from 'vitest';
import { Known } from '../../src/host/known.ts';

it('knows which games were started here before', () => {
  const all = new Map<string, string>();
  const store = () => ({ getItem: (k: string) => all.get(k) ?? null, setItem: (k: string, v: string) => void all.set(k, v) });
  const k = new Known(store);
  expect(k.has('tennis')).toBe(false);
  k.add('tennis');
  k.add('bowling');
  k.add('tennis');
  expect([k.has('tennis'), k.has('sword'), new Known(store).has('bowling')]).toEqual([true, false, true]);
  all.set('games-known', '{"a"');
  expect(new Known(store).has('tennis')).toBe(false);
});

it('for this visit where the browser keeps nothing', () => {
  const k = new Known(() => { throw new Error('forbidden'); });
  k.add('tennis');
  expect([k.has('tennis'), k.has('sword')]).toEqual([true, false]);
});
