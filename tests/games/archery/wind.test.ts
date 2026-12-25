import { describe, expect, it } from 'vitest';
import { createRng } from '../../../src/core/rng.ts';
import { ARCHERY_AI, waitFor } from '../../../src/games/archery/ai.ts';
import { course } from '../../../src/games/archery/course.ts';
import { airOf, gustAt, windAt } from '../../../src/games/archery/wind.ts';

const LIMITS = [{ lull: [0, 0], most: 0 }, { lull: [0, 1], most: 3 }, { lull: [1, 1], most: 4 }, { lull: [2, 2], most: 7 }] as const;
const STEP = 1 / 60;

describe('the wind', () => {
  it('stays inside what the design allows, to one side at each target, and never jumps', () => {
    const sides = new Set<number>();
    for (let seed = 0; seed < 150; seed++) {
      airOf(seed, course(seed, 4)).forEach((air, i) => {
        const { lull, most } = LIMITS[i]!;
        let last = windAt(air, 0);
        let [strong, weak] = [0, 99];
        for (let t = 0; t < 100; t += STEP) { // past where it begins again
          const w = windAt(air, t);
          if (Math.abs(w - last) > 0.1 || w * air.side < 0) expect.fail(`seed ${seed}, target ${i}, ${t} s: from ${last} to ${w}`);
          last = w;
          strong = Math.max(strong, Math.abs(w));
          weak = Math.min(weak, Math.abs(w));
        }
        expect(strong).toBeLessThanOrEqual(most);
        expect(strong).toBeGreaterThanOrEqual(most * 0.8);
        expect(weak).toBeGreaterThanOrEqual(lull[0]);
        expect(weak).toBeLessThanOrEqual(lull[1]);
        if (i > 0) sides.add(air.side);
      });
    }
    expect(sides.size).toBe(2);
  });

  it('knows how strong the gust is that comes next, or blows', () => {
    const air = airOf(4, course(4, 4))[3]!;
    let [strong, gust] = [0, gustAt(air, 0)];
    const seen = new Set([gust]);
    for (let t = 0; t < 60; t += STEP) {
      if (gustAt(air, t) !== gust) { // the next spell: the last one was as strong as it said
        expect(strong).toBeCloseTo(gust, 2);
        [strong, gust] = [0, gustAt(air, t)];
        seen.add(gust);
      }
      strong = Math.max(strong, Math.abs(windAt(air, t)));
    }
    expect(seen.size).toBeGreaterThan(5);
  });

  it('has a lull at least every 8 s, for at least 1.5 s', () => {
    for (let seed = 0; seed < 300; seed++) {
      for (const air of airOf(seed, course(seed, 4)).slice(1)) {
        const starts: number[] = [];
        let since: number | null = null;
        for (let t = 0; t < 120; t += STEP) {
          const calm = Math.abs(windAt(air, t)) < air.calm + 1e-9;
          if (calm && since === null) starts.push(since = t);
          if (!calm && since !== null) {
            expect(t - since).toBeGreaterThanOrEqual(1.5);
            since = null;
          }
        }
        expect(starts[0]).toBe(0);
        for (let i = 1; i < starts.length; i++) expect(starts[i]! - starts[i - 1]!).toBeLessThanOrEqual(8);
      }
    }
  });

  it('is the same for the same seed, and in a shorter game', () => {
    expect(airOf(7, course(7, 4))).toEqual(airOf(7, course(7, 4)));
    expect(airOf(7, course(7, 2))).toEqual(airOf(7, course(7, 4)).slice(0, 2));
    expect(airOf(7, course(7, 4))).not.toEqual(airOf(8, course(8, 4)));
  });

  it('is there before the turn began, and is a number for ever', () => {
    const air = airOf(3, course(3, 4))[3]!;
    expect(windAt(air, -0.4)).toBe(windAt(air, 0));
    for (const t of [1e3, 1e5]) expect(Math.abs(windAt(air, t))).toBeLessThanOrEqual(7);
  });
});

it('is waited out by the computer: never on Easy, at most 2 s on Hard, and to good purpose', () => {
  const rng = createRng(4);
  let [now, waited, waits] = [0, 0, 0];
  for (let seed = 0; seed < 200; seed++) {
    const air = airOf(seed, course(seed, 4))[3]!;
    for (let from = 0; from < 20; from += 1.3) {
      expect(waitFor(air, from, ARCHERY_AI.easy, rng)).toBe(0);
      expect(waitFor(air, from, ARCHERY_AI.normal, rng)).toBeLessThanOrEqual(1.5 + 1e-9);
      const wait = waitFor(air, from, ARCHERY_AI.hard, rng);
      expect(wait).toBeLessThanOrEqual(2 + 1e-9);
      now += Math.abs(windAt(air, from));
      waited += Math.abs(windAt(air, from + wait));
      if (wait > 0) waits++;
    }
  }
  expect(waits).toBeGreaterThan(500);
  expect(waited).toBeLessThan(now * 0.8);
});
