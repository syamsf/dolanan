import { describe, expect, it } from 'vitest';
import { CHARGE, clashes, COUNTER, cross, DECK, facing, guardOf, judge, lineOf, looseAt, pushOf, reachAt, snap, strengthOf, TIMELY } from '../../../src/games/sword/rules.ts';

const LINES = [0, 45, 90, 135];

describe('lines', () => {
  it('are the slope of a sword, whichever end is up', () => {
    expect([lineOf(1, 0), lineOf(-1, 0), lineOf(1, 1), lineOf(-1, -1), lineOf(0, 1), lineOf(0, -1), lineOf(-1, 1)]).toEqual([0, 0, 45, 45, 90, 90, 135]);
  });
  it('cross at up to 90 degrees', () => {
    expect([cross(0, 90), cross(170, 10), cross(45, 135), cross(10, 10), cross(100, 5)]).toEqual([90, 20, 90, 0, 85]);
  });
  it('lean the other way for the one opposite', () => {
    expect(LINES.map(facing)).toEqual([0, 135, 90, 45]);
    for (let a = 0; a < 180; a += 7) expect(facing(facing(a))).toBeCloseTo(a, 9);
  });
  it('are one of four, the nearest', () => {
    expect([snap(0), snap(22), snap(23), snap(88), snap(157), snap(158), snap(179.9)]).toEqual([0, 0, 45, 90, 135, 0, 0]);
  });
  it('do not guard when the sword points at the other one', () => {
    expect(guardOf(0, 0)).toBeNull();
    expect(guardOf(0.2, 0.2)).toBeNull();
    expect(guardOf(0, 0.36)).toBe(90);
  });
});

describe('a swing at a guard', () => {
  it('gets past along it, is blocked across it, and glances off between', () => {
    const table = LINES.map((swing) => LINES.map((guard) => judge(swing, guard)[0]).join(''));
    expect(table).toEqual(['hgbg', 'ghgb', 'bghg', 'gbgh']);
  });
  it('hits whoever has none', () => {
    for (const l of LINES) expect(judge(l, null)).toBe('hit');
  });
  it('may be up to 35 degrees off, and is blocked by the nearest line that is square to it', () => {
    expect(judge(90, 55)).toBe('hit');
    expect(judge(90, 54)).toBe('glance');
    expect(judge(90, 24)).toBe('glance');
    expect(judge(90, 22)).toBe('blocked');
    expect(judge(90, 160)).toBe('blocked');
  });
  it('is judged the same from both sides', () => {
    for (let a = 0; a < 180; a += 5) for (let b = 0; b < 180; b += 5) {
      if (a % 45 === 20 || a % 45 === 25 || b % 45 === 20 || b % 45 === 25) continue; // right between two of the four lines
      expect(judge(facing(a), facing(b)), `${a} at ${b}`).toBe(judge(a, b));
    }
  });
  it('meets another swing only if their lines cross', () => {
    expect([clashes(0, 0), clashes(90, 60), clashes(0, 45), clashes(0, 90)]).toEqual([false, false, true, true]);
  });
});

describe('the push', () => {
  it('is 0.3 m to 0.8 m, and half as much again for a counter', () => {
    expect([pushOf(0), pushOf(1), pushOf(-3), pushOf(7)]).toEqual([0.3, 0.8, 0.3, 0.8]);
    expect(pushOf(1, 1.5)).toBeCloseTo(1.2);
  });
  it('gets less with every swing that comes too soon, step by step, but never nothing', () => {
    expect([0, 1, 2, 3, 9].map((t) => Math.round(strengthOf(t) * 100))).toEqual([100, 70, 40, 35, 35]);
  });
  it('of a full sword does not win a round with one hit from the middle of the whole deck, even after a perfect block', () => {
    expect(DECK.gap + TIMELY.slide + pushOf(1, COUNTER) + CHARGE.more).toBeLessThan(DECK.reach[0]);
  });
});

describe('the deck', () => {
  it('is whole for 45 s, and then loses a ring every 8 s until the smallest', () => {
    expect([0, 44.9, 45, 52.9, 53, 61, 500].map(reachAt)).toEqual([3.5, 3.5, 3.1, 3.1, 2.7, 2.35, 2.35]);
  });
  it('shakes for 3 s before each ring falls', () => {
    expect([41.9, 45.5, 49.9, 61, 100].map(looseAt)).toEqual([null, null, null, null, null]);
    expect(looseAt(42)).toBeCloseTo(3);
    expect(looseAt(44.5)).toBeCloseTo(0.5);
    expect(looseAt(58.5)).toBeCloseTo(2.5);
  });
  it('is never so small that one hit from its middle is enough, but two strong ones are', () => {
    const least = DECK.reach.at(-1)!;
    expect(DECK.gap + pushOf(1)).toBeLessThan(least);
    expect(DECK.gap + 2 * pushOf(1)).toBeGreaterThan(least);
    expect(least).toBeGreaterThan(DECK.gap); // so the two can never fall at once
  });
});
