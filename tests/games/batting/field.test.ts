import { describe, expect, it } from 'vitest';
import { createRng } from '../../../src/core/rng.ts';
import { bat, type Launch } from '../../../src/games/batting/ball.ts';
import { coverAt, Field, runnerAt, type FieldEvent, type Hands, type Runner } from '../../../src/games/batting/field.ts';
import { B, BASES } from '../../../src/games/batting/rules.ts';

const SURE: Hands = { holds: 1, picks: 1, turn: 0.6, throws: B.throws, person: false };
const ball = (v: number, up: number, turn = 0): Launch => ({ v, up, turn, q: 1 });
function field(l: Launch, on: number[] = [], o: { outs?: number; hands?: Partial<Hands>; seed?: number } = {}): Field {
  const runners: Runner[] = [...on.map((b, i) => runnerAt(i + 1, b)), runnerAt(0, 0)];
  return new Field(l, runners, o.outs ?? 0, { ...SURE, ...o.hands }, createRng(o.seed ?? 1));
}
function play(f: Field, legs = 1, each?: (f: Field) => void): FieldEvent[] {
  const all: FieldEvent[] = [];
  for (let i = 0; i < 60 * 25 && !f.done; i++) { each?.(f); f.step(1 / 60, () => B.run * legs); all.push(...f.events.splice(0)); }
  expect(f.done).toBe(true);
  return all;
}
const is = (all: readonly FieldEvent[], k: FieldEvent['is']): FieldEvent[] => all.filter((e) => e.is === k);

describe('a ball in play', () => {
  it('always comes to an end, nobody is ever at two places, and never are two on one base', () => {
    const rng = createRng(8);
    const seen: Record<string, number> = {};
    let near = 0;
    for (let i = 0; i < 220; i++) {
      const r = bat('fast', (rng() - 0.5) * 0.24, rng(), rng() < 0.4 ? 1 : rng() < 0.7 ? 0 : -1, rng);
      if (r.is !== 'ball') continue;
      const on = [1, 2, 3].filter(() => rng() < 0.4);
      const outs = Math.floor(rng() * 3);
      const f = field(r.l, on, { outs, seed: i, hands: { holds: 0.8, picks: 0.9 } });
      let was: { x: number; z: number }[] | null = null;
      const all = play(f, 0.85 + rng() * 0.4, (q) => {
        if (was) q.men.forEach((m, k) => expect(Math.hypot(m.x - was![k]!.x, m.z - was![k]!.z)).toBeLessThan(0.35));
        was = q.men.map(({ x, z }) => ({ x, z }));
        for (const [i, a] of q.men.entries()) for (const b of q.men.slice(i + 1)) if (Math.hypot(a.x - b.x, a.z - b.z) < 0.35) near++;
        for (const b of q.runners) { if (b.out) expect(b.slides).toBe(false); }
        for (const b of q.runners) expect(b.at).toBeLessThanOrEqual(b.to);
      });
      for (const e of all) seen[e.is] = (seen[e.is] ?? 0) + 1;
      expect(outs + f.outs).toBeLessThanOrEqual(3);
      if (outs + f.outs < 3) { const stand = f.runners.filter((q) => !q.out && !q.home).map((q) => q.to); expect(new Set(stand).size, JSON.stringify([r.l, on, stand])).toBe(stand.length); }
      if (outs + f.outs < 3 && !f.path.foul) for (const q of f.runners) expect(q.out || q.home || q.at === q.to).toBe(true);
    }
    expect(near).toBeLessThan(170); // pictures, in all of them: one who runs past another, and nobody who stands inside somebody
    for (const k of ['caught', 'got', 'dropped', 'threw', 'out', 'safe', 'goes', 'run']) expect(seen[k], k).toBeGreaterThan(5);
  }, 30_000);
  it('over the fence brings everybody home', () => {
    const f = field(ball(29, 0.56), [1, 3]);
    expect(f.path.home).toBe(true);
    expect(is(play(f), 'run')).toHaveLength(3);
    expect(f.t).toBeLessThan(10); // nobody has to do anything meanwhile
  });
  it('high and held is an out, and the others stay until it is', () => {
    const f = field(ball(17, 0.75), [1]);
    expect(f.high).toBe(true);
    const all = play(f, 1, (q) => { if (q.ball.is === 'path') expect(q.runners[0]!.to).toBe(1); });
    expect(is(all, 'caught')).toHaveLength(1);
    expect(f.batter.out).toBe(true);
  });
  it('that is dropped sends them on', () => {
    const f = field(ball(17, 0.75), [1], { hands: { holds: 0 } });
    const all = play(f);
    expect(is(all, 'dropped')).toHaveLength(1);
    expect(f.batter.to).toBeGreaterThan(0);
    expect(f.runners[0]!.to).toBeGreaterThan(1);
  });
  it('on the ground is a race: whoever runs with all they have is safe where a slow one is out', () => {
    let [fast, slow] = [0, 0];
    for (let i = 0; i < 40; i++) {
      const l = ball(12 + i * 0.25, 0.02, -0.5 + (i % 9) * 0.12);
      if (!play(field(l), 1.24).some((e) => e.is === 'out')) fast++;
      if (!play(field(l), 0.84).some((e) => e.is === 'out')) slow++;
    }
    expect(fast).toBeGreaterThan(slow + 8);
  });
  it('can be two outs: the one who had to go, and the batter', () => {
    let two = 0;
    for (let i = 0; i < 60; i++) { const f = field(ball(11 + i * 0.2, 0.02, -0.45 + (i % 7) * 0.13), [1], { hands: { turn: 0.4 } }); play(f, 0.84); if (f.outs === 2) two++; }
    expect(two).toBeGreaterThan(2);
  });
  it('nobody comes home when the batter is the third out at first', () => {
    for (let i = 0; i < 60; i++) {
      const f = field(ball(11 + i * 0.2, 0.02, -0.45 + (i % 7) * 0.13), [3], { outs: 2 });
      const all = play(f, 0.9);
      if (f.batter.out && f.batter.to === 1) expect(is(all, 'run')).toHaveLength(0);
    }
  });
});

describe('a hand in the field', () => {
  const low = { holds: 0, picks: 0, person: true } as const;
  it('that closes the glove in time holds what would be dropped; too early or not at all does not', () => {
    for (const [off, held] of [[0, true], [-0.2, true], [0.1, true], [-0.4, false], [null, false]] as const) {
      const f = field(ball(17, 0.75), [], { hands: low });
      let done = false;
      const all = play(f, 1, (q) => { if (off !== null && !done && q.t >= q.goal!.t + off) { done = true; expect(q.press(0)).toBe('catch'); } });
      expect(is(all, 'caught').length, String(off)).toBe(held ? 1 : 0);
    }
  });
  it('of somebody at another screen counts as well: they see it later', () => {
    for (const late of [0.1, 0.3]) {
      const f = field(ball(17, 0.75), [], { hands: { ...low, late } });
      let done = false;
      const all = play(f, 1, (q) => { if (!done && q.t >= q.goal!.t + late + 0.06) { done = true; expect(q.press(late + 0.06)).toBe('catch'); } });
      expect(is(all, 'caught'), String(late)).toHaveLength(1);
    }
  });
  it('throws it sooner than it would go by itself', () => {
    const at = (swings: boolean): number => {
      const f = field(ball(13, 0.02, 0.1), [], { hands: { ...low, picks: 1, turn: 1.2 } });
      let t = 0;
      play(f, 0.84, (q) => { if (swings && q.ball.is === 'held' && q.ball.t > 0.2) q.press(0); if (!t && q.ball.is === 'thrown') t = q.t; });
      return t;
    };
    expect(at(true)).toBeGreaterThan(0);
    expect(at(true)).toBeLessThan(at(false) - 0.5);
  });
});
it('whoever takes a throw stands beside the base, not on the way of who runs', () => {
  for (const b of [1, 2, 3, 4]) { const c = coverAt(b); const d = Math.hypot(c.x - BASES[b]!.x, c.z - BASES[b]!.z); expect(d).toBeGreaterThan(0.5); expect(d).toBeLessThan(1); }
});
