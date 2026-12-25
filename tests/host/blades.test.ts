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
  const facts: StrikeFacts = { slot: 0, ai: false, round: 1, clock: 2, stab: false, line: 0, strength: 0.5, guard: 90, came: 'blocked', ageSec: 0.03 };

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
