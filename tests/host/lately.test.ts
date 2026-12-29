import { describe, expect, it } from 'vitest';
import { Lately } from '../../src/host/lately.ts';

function kept(first?: string) {
  const all = new Map<string, string>(first === undefined ? [] : [['lately', first]]);
  return () => ({ getItem: (k: string) => all.get(k) ?? null, setItem: (k: string, v: string) => void all.set(k, v) });
}

describe('what was played lately', () => {
  it('has the last one first, each once, and ten at most', () => {
    const store = kept();
    const l = new Lately(store);
    for (const id of ['a', 'b', 'a']) l.played(id);
    expect(l.ids).toEqual(['a', 'b']);
    for (let i = 1; i <= 9; i++) l.played(`g${i}`);
    expect(l.ids).toEqual(['g9', 'g8', 'g7', 'g6', 'g5', 'g4', 'g3', 'g2', 'g1', 'a']);
    expect(new Lately(store).ids).toEqual(l.ids);
  });
  it('is known for this visit where the browser keeps nothing', () => {
    const l = new Lately(() => { throw new Error('forbidden'); });
    expect(l.ids).toEqual([]);
    l.played('tennis');
    expect(l.ids).toEqual(['tennis']);
  });
  it('makes the best of what is kept there', () => {
    for (const rubbish of ['{', '5', 'null', '{"a":1}']) expect(new Lately(kept(rubbish)).ids, rubbish).toEqual([]);
    expect(new Lately(kept('[1,null,"tennis","tennis",["x"]]')).ids).toEqual(['tennis']);
    expect(new Lately(kept(JSON.stringify(Array.from({ length: 30 }, (_, i) => `g${i}`)))).ids).toHaveLength(10);
  });
});
