import { describe, expect, it } from 'vitest';
import type { StrikeFacts } from '../../src/core/game.ts';
import { Blades, BladeWatch, hasFought, isNew } from '../../src/host/blades.ts';
import type { PhoneMsg } from '../../src/shared/protocol.ts';

type Blade = Extract<PhoneMsg, { type: 'blade' }>;
/** 10 ms apart from `from`: still, or turning to the right at `dps`. */
function turning(from: number, n: number, dps: number): Blade[] {
  return Array.from({ length: n }, (_, i) => {
    const a = (-dps * i * 0.01 * Math.PI) / 180;
    return { type: 'blade', t: from + i * 10, q: [Math.cos(a / 2), 0, 0, Math.sin(a / 2)], step: 5, g: [0, 0, -dps, 0, 0, 0] };
  });
}

describe('a watch on a phone', () => {
  it('loses it when nothing is heard for 0.6 s, and has it back once it is quick again', () => {
    const w = new BladeWatch(0);
    w.heard(20, 1000);
    expect(w.lost(1550)).toBe(false);
    expect(w.lost(1600)).toBe(true);
    w.heard(400, 1700); // what was kept back comes all at once, still old
    expect(w.lost(1700)).toBe(true);
    w.heard(30, 1720);
    expect(w.lost(1720)).toBe(false);
  });

  it('loses one that sends, but everything too late', () => {
    const w = new BladeWatch(0);
    w.heard(700, 1000);
    expect(w.lost(1000)).toBe(true);
  });

  it('has it back after a second of news that is late but steady', () => {
    const w = new BladeWatch(0);
    const at = (now: number, late: number): boolean => { w.heard(late, now); return w.lost(now); };
    expect(at(1000, 700)).toBe(true);
    for (let t = 1010; t < 2000; t += 10) expect(at(t, 300), `${t}`).toBe(true);
    expect(at(2020, 300)).toBe(false);
    for (let t = 2030; t < 4000; t += 10) expect(at(t, 300)).toBe(false);
  });

  it('gives it 3 s to begin', () => {
    const w = new BladeWatch(1000);
    expect(w.lost(3900)).toBe(false);
    expect(w.lost(4100)).toBe(true);
  });

  it('calls it slow when it is usually late, not for a hiccup', () => {
    const slow = (late: (i: number) => number, n = 550): boolean => {
      const w = new BladeWatch(0);
      for (let i = 0; i < n; i++) w.heard(late(i), i * 10);
      return w.slow(n * 10);
    };
    expect(slow(() => 40)).toBe(false);
    expect(slow((i) => (i % 5 === 0 ? 400 : 40))).toBe(false);
    expect(slow(() => 180)).toBe(true);
    expect(slow(() => 180, 200)).toBe(false); // too soon to say
  });
});

describe('Blades', () => {
  const facts: StrikeFacts = { slot: 0, ai: false, round: 1, clock: 2, stab: false, line: 0, strength: 0.5, guard: 90, came: 'blocked', push: 0, edge: 2, wild: false, full: false, timely: false, ageSec: 0.03 };

  it('makes inputs of a phone\u2019s messages and keeps its moves with what came of them', () => {
    const b = new Blades();
    b.begin(['a'], 0);
    const inputs = [...turning(0, 10, 0), ...turning(100, 25, 400)].flatMap((m) => b.feed('a', m, 0.02, m.t + 20));
    expect(inputs.filter((i) => i.kind === 'cut')).toHaveLength(1);
    b.struck('a', facts);
    b.struck('a', { ...facts, came: 'hit' }); // of nothing it knows
    b.met('a', { ...facts, slot: 2, ai: true, came: 'hit' });
    const [{ phoneId, data }] = b.take() as [{ phoneId: string; data: { kind: string; moves: Record<string, unknown>[] } }];
    expect(phoneId).toBe('a');
    expect(data.kind).toBe('moves');
    expect(data.moves.map((m) => [m.move, (m.came as StrikeFacts).came])).toEqual([['cut', 'blocked'], ['theirs', 'hit']]);
    expect((data.moves[1]!.trace as unknown[]).length).toBeGreaterThan(10);
    expect(b.take()).toEqual([]);
  });

  it('keeps no more than a save may hold', () => {
    const b = new Blades();
    for (let k = 0; k < 80; k++) {
      for (const m of [...turning(k * 1000, 25, 400), ...turning(k * 1000 + 250, 70, 0)]) b.feed('a', m, 0.02, m.t);
    }
    const [{ data }] = b.take() as unknown as [{ data: { moves: unknown[] } }];
    expect(data.moves).toHaveLength(60);
    expect(JSON.stringify(data).length).toBeLessThan(240_000);
  });

  /** Holds still from `t` on, pointing `deg` to the left, and says so for `ms`; each message goes to `each` after the check of that moment. */
  const says = (b: Blades, t: number, ms: number, deg: number, each: (c: ReturnType<Blades['check']>, now: number, way: number) => void, salute = false): void => {
    const a = (deg * Math.PI) / 360;
    for (let now = t; now < t + ms; now += 10) {
      const [blade] = b.feed('a', { type: 'blade', t: now, q: [Math.cos(a), 0, 0, Math.sin(a)], step: 5, g: [1, 0, 1, 0, 0, 0] }, 0.02, now);
      each(b.check(['a'], now, salute), now, blade!.kind === 'blade' ? blade.way.x : NaN);
    }
  };

  it('waits for a silent phone for 2 s, then gives it up until it is back', () => {
    const b = new Blades();
    b.begin(['a'], 0);
    says(b, 0, 1000, 0, () => {}, true);
    says(b, 1000, 100, 0, (c) => expect(c).toEqual({ waits: null, gone: [], back: [] }));
    expect(b.check(['a'], 1800, false)).toEqual({ waits: { id: 'a', for: 'news' }, gone: [], back: [] });
    expect(b.check(['a'], 3700, false).waits).toEqual({ id: 'a', for: 'news' });
    expect(b.check(['a'], 3810, false)).toEqual({ waits: null, gone: ['a'], back: [] });
    expect(b.gone('a')).toBe(true);
    expect(b.check(['a'], 60_000, false)).toEqual({ waits: null, gone: [], back: [] }); // told once
    let back = 0;
    says(b, 60_010, 100, 0, (c) => { back += c.back.length; });
    expect(back).toBe(1);
    expect(b.gone('a')).toBe(false);
  });

  it('gives a phone time to begin whenever it is its turn again', () => {
    const b = new Blades();
    b.begin(['a'], 0);
    says(b, 0, 1000, 0, () => {}, true);
    b.check([], 1000, false); // the computer has its place
    expect(b.check(['a'], 20_000, true).waits).toBeNull();
    expect(b.check(['a'], 22_900, true).waits).toBeNull();
    expect(b.check(['a'], 23_100, true).waits).toEqual({ id: 'a', for: 'news' });
  });

  it('asks a phone that is back in mid-fight where the other one is, for 5 s at most', () => {
    const b = new Blades();
    b.begin(['a'], 0);
    says(b, 0, 1000, 0, () => {}, true);
    b.forget('a');
    let waited = 0;
    // It holds a guard to the left, which is no direction at all until it has pointed somewhere.
    says(b, 2000, 300, 90, (c) => { expect(c.waits).toEqual({ id: 'a', for: 'aim' }); });
    b.feed('a', { type: 'blade', t: 2295, q: [1, 0, 0, 0], step: 5, g: [0, 0, 300, 0, 0, 0] }, 0.02, 2295); // and then it turns
    says(b, 2300, 1000, 20, (c, now) => { if (c.waits) waited = now; });
    expect(waited).toBeGreaterThan(2600);
    expect(waited).toBeLessThan(2900);
    says(b, 3300, 100, 20, (_, __, x) => expect(x).toBeCloseTo(0));
    // Never still: it goes on all the same.
    b.forget('a');
    for (let now = 4000; now < 12_000; now += 10) {
      b.feed('a', { type: 'blade', t: now, q: [1, 0, 0, 0], step: 5, g: [90, 0, 90, 0, 0, 0] }, 0.02, now);
      if (b.check(['a'], now, false).waits) waited = now;
    }
    expect(waited).toBeGreaterThan(8900);
    expect(waited).toBeLessThan(9100);
  });

  it('does not wait for a phone that has only just come back', () => {
    const b = new Blades();
    b.begin(['a'], 0);
    expect(b.lost('a', 5000)).toBe(true);
    b.forget('a');
    expect(b.lost('a', 5000)).toBe(false);
  });
});

it('knows which phones have fought here before', () => {
  const kept = new Map<string, string>();
  const store = () => ({ getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) });
  expect(isNew(store, 'a')).toBe(true);
  hasFought(store, 'a');
  hasFought(store, 'a');
  expect(isNew(store, 'a')).toBe(false);
  expect(isNew(store, 'b')).toBe(true);
  expect([...kept.values()]).toEqual(['["a"]']);
  const blocked = (): never => { throw new Error('blocked'); };
  expect(isNew(blocked, 'a')).toBe(true);
  hasFought(blocked, 'a');
  kept.set('sword-phones', '{');
  expect(isNew(store, 'a')).toBe(true);
});
