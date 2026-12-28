import { describe, expect, it } from 'vitest';
import { createRng } from '../../../src/core/rng.ts';
import { chance, Memory, type Mind } from '../../../src/games/shell/mind.ts';
import type { ShellKind } from '../../../src/games/shell/rules.ts';

const L: ShellKind = 'live';
const B: ShellKind = 'blank';
const mind = (o: Partial<Mind> & { live: number; blank: number }): Mind => {
  const { live, blank, ...over } = o;
  const gone = over.gone?.length ?? 0;
  return { told: { live, blank }, gone: [], seen: new Map(), left: live + blank - gone, turned: false, ...over };
};
const shell = (id: number, kind: ShellKind, turned = false) => ({ id, kind, turned });

describe('the chance that the chamber is live', () => {
  it.each<[string, Mind, number]>([
    ['as told', mind({ live: 3, blank: 2 }), 0.6],
    ['after a live one', mind({ live: 3, blank: 2, gone: [L] }), 0.5],
    ['seen', mind({ live: 3, blank: 2, seen: new Map([[0, L]]) }), 1],
    ['turned unseen', mind({ live: 3, blank: 2, turned: true }), 0.4],
    ['with the only live one seen further back', mind({ live: 1, blank: 1, seen: new Map([[1, L]]) }), 0],
    ['with a live one forgotten', mind({ live: 3, blank: 2, left: 4 }), 0.6],
  ])('%s', (_, m, p) => { expect(chance(m)).toBeCloseTo(p); });
});

describe('a memory', () => {
  const fresh = (keeps = 1): Memory => {
    const m = new Memory(keeps, createRng(1));
    m.newLoad({ live: 2, blank: 2 });
    return m;
  };
  it('keeps what it saw with the shell, not with the place', () => {
    const m = fresh();
    m.sees(3, { id: 13, kind: B });
    expect([...m.mind.seen]).toEqual([[2, B]]);
    m.out(shell(11, L));
    expect(m.mind).toMatchObject({ gone: [L], left: 3 });
    expect([...m.mind.seen]).toEqual([[1, B]]);
    expect([...m.ids]).toEqual([13]);
    m.out(shell(12, L));
    m.out(shell(13, B));
    expect([m.mind.seen.size, m.mind.left, m.ids.size]).toEqual([0, 1, 0]);
  });
  it('turns what it saw with the coin', () => {
    const m = fresh();
    m.sees(1, { id: 11, kind: L });
    m.turns();
    expect(chance(m.mind)).toBe(0);
    m.turns();
    expect(chance(m.mind)).toBe(1);
  });
  it('counts a turned shell as what it was loaded as', () => {
    const m = fresh();
    m.turns();
    m.out(shell(11, L, true));
    expect(m.mind).toMatchObject({ gone: [B], turned: false });
  });
  it.each([0.6, 0.9, 1])('keeps %f of the spent ones', (keeps) => {
    const m = new Memory(keeps, createRng(5));
    let kept = 0;
    for (let i = 0; i < 1000; i++) {
      m.newLoad({ live: 3, blank: 2 });
      expect(m.mind.gone).toEqual([]);
      for (let n = 0; n < 5; n++) m.out(shell(n, L));
      kept += m.mind.gone.length;
    }
    expect(kept / 5000).toBeGreaterThanOrEqual(keeps - 0.02);
    expect(kept / 5000).toBeLessThanOrEqual(keeps + 0.02);
  });
});
