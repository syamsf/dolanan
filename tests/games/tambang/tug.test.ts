import { describe, expect, it } from 'vitest';
import { LEVELS, T, type Level } from '../../../src/games/tambang/rules.ts';
import { Tug, type Side, type TugEvent } from '../../../src/games/tambang/tug.ts';

/** A computer that does nothing by itself. */
const CALM: Level = { ...LEVELS.normal, slow: 1, every: 999, counter: 0, guard: 0, feint: 0 };
function make(slots: readonly number[], people: readonly number[], level = CALM): Tug {
  const g = new Tug(slots, (s) => (people.includes(s) ? null : level), 2, () => 0.5);
  if (level === CALM) for (const p of g.all) p.next = 999;
  run(g, T.count + 0.05);
  return g;
}
function run(g: Tug, sec: number, each: () => void = () => {}): TugEvent[] { for (let i = 0; i < sec * 60; i++) { each(); g.step(1 / 60); } return g.events.splice(0); }
const is = (all: readonly TugEvent[], what: TugEvent['is'], side?: Side): boolean => all.some((e) => e.is === what && (side === undefined || ('side' in e && e.side === side)));

describe('the rope', () => {
  it('stands still while nobody heaves', () => {
    const g = make([0, 2], [0]);
    run(g, 5);
    expect(g.x).toBe(0);
  });
  it('comes a little when one heaves at somebody who stands', () => {
    const g = make([0, 2], [0]);
    expect(g.heave(0)).toBe(true);
    run(g, 1.4);
    expect(g.x).toBeGreaterThan(0.06);
    expect(g.x).toBeLessThan(0.2);
  });
  it('does not come when they have dug in, and then one is open for longer', () => {
    const g = make([0, 2], [0]);
    g.of(2).until = 99;
    run(g, 0.2);
    g.heave(0);
    expect(is(run(g, 0.6), 'held')).toBe(true);
    expect(Math.abs(g.x)).toBeLessThan(0.02);
    expect(g.of(0)).toMatchObject({ does: 'open', long: T.stuck });
  });
  it('makes them slide when they are open, for both sides alike', () => {
    for (const [by, on] of [[0, 2], [2, 0]] as const) {
      const g = make([0, 2], [0, 2]);
      Object.assign(g.of(on), { does: 'open', t: 0, long: 0.95 });
      g.heave(by);
      const all = run(g, 1.6);
      expect(is(all, 'slip', on ? 1 : 0)).toBe(true);
      expect(Math.abs(g.x)).toBeGreaterThan(0.3);
      expect(Math.sign(g.x)).toBe(by ? -1 : 1);
    }
  });
  it('is stopped sooner by whoever digs in as they slide', () => {
    const slid = (digs: boolean): number => {
      const g = make([0, 2], [0, 2]);
      Object.assign(g.of(2), { does: 'open', t: 0, long: 0.95, brace: digs });
      g.heave(0);
      run(g, 1.6);
      return g.x;
    };
    expect(slid(true)).toBeLessThan(slid(false) - 0.05);
  });
  it('takes two who pull together to move two who stand, and a computer pulls with its person', () => {
    const moved = (people: readonly number[], who: readonly number[]): number => { const g = make([0, 1, 2, 3], people); for (const s of who) g.heave(s); run(g, 1.4); return g.x; };
    expect(moved([0, 1], [0])).toBeLessThan(0.02);
    expect(moved([0, 1], [0, 1])).toBeGreaterThan(0.06);
    expect(moved([0], [0])).toBeGreaterThan(0.06);
  });
});

describe('a heave', () => {
  it('is seen coming by another person, but not when they are open', () => {
    const g = make([0, 2], [0, 2]);
    g.heave(0);
    expect(g.of(0).long).toBe(T.seen);
    const h = make([0, 2], [0, 2]);
    Object.assign(h.of(2), { does: 'open', t: 0, long: 0.9 });
    h.heave(0);
    expect(h.of(0).long).toBe(T.load);
  });
  it('begins sooner by as much as the news of it was late', () => {
    const g = make([0, 2], [0]);
    g.heave(0, 0.08);
    expect(g.of(0).long).toBeCloseTo(T.load - 0.08);
    const h = make([0, 2], [0]);
    h.heave(0, 0.5);
    expect(h.of(0).long).toBe(T.least);
  });
  it('cannot follow at once on another one, nor come from somebody who slides', () => {
    const g = make([0, 2], [0]);
    g.heave(0);
    expect(g.heave(0)).toBe(false);
    run(g, 0.6);
    expect(g.of(0).does).toBe('open');
    expect(g.heave(0)).toBe(false);
    run(g, 1);
    expect(g.heave(0)).toBe(true);
    Object.assign(g.of(0), { does: 'slide', t: 0, long: 9 });
    expect(g.heave(0)).toBe(false);
  });
  it('costs breath, and is weak without', () => {
    const g = make([0, 2], [0]);
    g.heave(0);
    run(g, 0.3);
    expect(g.of(0).breath).toBeCloseTo(1 - T.cost, 1);
    run(g, 2);
    g.of(0).breath = 0.1;
    const x = g.x;
    g.heave(0);
    expect(run(g, 1).some((e) => e.is === 'heave' && e.tired)).toBe(true);
    expect(g.x - x).toBeLessThan(0.03);
  });
});

describe('a pull', () => {
  it('ends at the line, and a match when one side has enough of them', () => {
    const g = make([0, 2], [0]);
    for (const wins of [1, 2]) {
      g.x = T.line - 0.01;
      g.v = 2;
      expect(is(run(g, 0.2), 'pull', 0)).toBe(true);
      expect(g.wins).toEqual([wins, 0]);
      run(g, T.rest + T.count + 0.2);
    }
    expect(g.over).toBe(0);
  });
  it('ends by time for whoever is ahead, and also when nobody ever moves', () => {
    const g = make([0, 2], [0]);
    g.x = -0.3;
    expect(is(run(g, T.sec + 0.1), 'pull', 1)).toBe(true);
    const h = make([0, 2], [0, 2]);
    run(h, T.sec + 1);
    expect(h.won).toBe(null);
    run(h, T.more);
    expect(h.won).not.toBe(null);
  });
  it('goes the same at any speed of the picture, more or less', () => {
    const at = (fps: number): number => { const g = make([0, 2], [0]); Object.assign(g.of(2), { does: 'open', t: 0, long: 0.95 }); g.heave(0); for (let i = 0; i < fps * 1.6; i++) g.step(1 / fps); return g.x; };
    expect(Math.abs(at(120) - at(60))).toBeLessThan(0.06);
  });
});
