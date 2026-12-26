import { describe, expect, it } from 'vitest';
import type { MatchLog } from '../../../src/core/matchlog.ts';
import { near } from '../../../src/core/reach.ts';
import { v3, type Vec3 } from '../../../src/core/vec.ts';
import { BCOURT } from '../../../src/games/badminton/court.ts';
import { BadmintonMatch } from '../../../src/games/badminton/match.ts';
import { solveShuttle } from '../../../src/games/badminton/shots.ts';

const STEP = 1 / 240;
const quiet = (): void => {};

/** Two people, and where each hit was sent. */
function played(mode: 'singles' | 'doubles' = 'singles') {
  const targets: Vec3[] = [];
  const swings: string[] = [];
  const log: MatchLog = {
    faced: quiet, planned: quiet, serveMissed: quiet, serveAgain: quiet, point: quiet,
    struck: (h) => targets.push(h.target), swung: (_s, how) => swings.push(how),
  };
  const m = new BadmintonMatch({ mode, length: 21, controllers: { 0: 'human', 1: 'human', 2: 'human', 3: 'human' }, difficulty: 'normal', seed: 3, log });
  const events: string[] = [];
  const step = (sec: number): void => {
    for (let t = 0; t < sec; t += STEP) for (const e of m.step(STEP)) events.push(e.type === 'swingMissed' ? e.why : e.type);
  };
  return { m, step, targets, swings, events };
}

/** A hit by `slot`, `off` s from the best moment, the swing arriving `age` s after it was made. */
function hit(slot: 0 | 2, steer: number | undefined, { off = 0, power = 0.9, age = 0, slow = 0, drop = false } = {}) {
  const g = played();
  const to = slot === 2 ? -1 : 1;
  g.m.setReach(slot, near(0, slow));
  g.m.forTest_launch(slot === 2 ? 0 : 2, solveShuttle(v3(0, 2.5, -to * 3), v3(0, 0, to * 5), 'clear'));
  g.step(0.05);
  g.step(g.m.view.contact!.inSec + off + age);
  g.m.input(slot, { kind: 'swing', ageSec: age, power, side: 'auto', ...(drop ? { drop } : {}), ...(steer === undefined ? {} : { steer }) });
  g.step(0.25); // an early one is struck when the shuttle gets there
  return { ...g, x: g.targets[0]?.x };
}

describe('badminton aimed with the phone', () => {
  it('goes to the hitter\u2019s own left and right, at any moment of the swing', () => {
    for (const off of [-0.1, 0, 0.1]) {
      expect(hit(0, 1, { off }).x).toBeCloseTo(BCOURT.singlesHalfWidth - 0.4, 5);
      expect(hit(0, -1, { off }).x).toBeCloseTo(-(BCOURT.singlesHalfWidth - 0.4), 5);
      expect(hit(2, 1, { off }).x).toBeCloseTo(-(BCOURT.singlesHalfWidth - 0.4), 5); // they look the other way
      expect(hit(0, 0, { off }).x).toBeCloseTo(0, 5);
    }
  });

  it('also a drop shot', () => expect(hit(0, 1, { power: 0.2, drop: true }).x).toBeGreaterThan(1.5));

  it('goes by the timing when the phone does not say', () => {
    expect(Math.abs(hit(0, undefined, { off: 0.1 }).x!)).toBeGreaterThan(1);
    expect(Math.abs(hit(0, undefined).x!)).toBeLessThan(0.3);
  });

  it.each(['singles', 'doubles'] as const)('a serve goes left, straight or right inside its box (%s)', (mode) => {
    for (const power of [0.3, 1]) {
      const xs = [-1, 0, 1].map((steer) => {
        const g = played(mode);
        g.step(0.5);
        g.m.input(g.m.view.serveWaitSlot!, { kind: 'swing', ageSec: 0, power, side: 'fore', steer });
        g.step(0.3); // it may be a wind-up: held a little
        return g.targets[0]!.x;
      });
      expect(xs[1]! - xs[0]!).toBeGreaterThan(0.7);
      expect(xs[2]! - xs[1]!).toBeGreaterThan(0.7);
      const half = mode === 'singles' ? BCOURT.singlesHalfWidth : BCOURT.doublesHalfWidth;
      expect(new Set(xs.map(Math.sign)).size).toBe(1); // all on the one side of the middle line
      for (const x of xs) {
        expect(Math.abs(x)).toBeGreaterThan(0.3);
        expect(Math.abs(x)).toBeLessThan(half - 0.3);
      }
    }
  });
});

describe('badminton on a slow line', () => {
  it('counts a swing that takes as long as the last ones did', () => {
    const lost = hit(0, 0, { off: 0.15, age: 0.33 });
    expect(lost.events).toContain('lag');
    expect(hit(0, 0, { off: 0.15, age: 0.33, slow: 0.25 }).swings).toEqual(['counted']);
  });

  it('waits no longer than 0.3 s', () => expect(hit(0, 0, { off: 0.15, age: 0.45, slow: 2 }).events).toContain('lag'));
});
