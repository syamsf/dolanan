import { expect, it } from 'vitest';
import type { SwordInput } from '../../src/core/game.ts';
import { SwordHand } from '../../src/core/swordHand.ts';

/** Turns the phone about the upright, so many deg/s for so many ms, one after the other; + to the left. Which way each swing went that counted. */
function hand(moves: readonly (readonly [dps: number, ms: number])[], lifts = true): number[] {
  const h = new SwordHand(lifts ? 400 : null);
  const out: number[] = [];
  let [t, a] = [1000, 0];
  for (const [dps, ms] of [[0, 300], ...moves, [0, 200]] as const) {
    for (let k = 0; k < ms; k += 10) {
      a += (dps * 0.01 * Math.PI) / 180;
      for (const i of h.feed({ t: t += 10, q: [Math.cos(a / 2), 0, 0, Math.sin(a / 2)], step: 10, g: [0, 0, dps, 0, 0, 0] }, 0)) if (i.kind === 'cut') out.push(Math.sign(i.x));
    }
  }
  return out;
}

it('a quick move counts, and neither the slow one before it nor the way back', () => {
  expect(hand([[-900, 120]])).toEqual([1]);
  expect(hand([[320, 200], [120, 20], [0, 30], [-400, 20], [-900, 130]])).toEqual([1]); // wound up first: until 2026-12-31 that was a swing to the left, and the real one was lost
  expect(hand([[-900, 120], [0, 300], [330, 300]])).toEqual([1]);
  expect(hand([[-950, 120], [0, 200], [440, 250]])).toEqual([1]); // quicker, but still only the way back
});
it('wound up so quickly that it looks like a swing, the real one after it still counts', () => {
  expect(hand([[430, 200], [0, 60], [-950, 130]])).toEqual([-1, 1]); // 2026-12-31: a real one of 999 deg/s was dropped as too soon
  expect(hand([[-900, 120], [0, 60], [700, 150]])).toEqual([1]); // but no way back is
  expect(hand([[430, 200], [0, 60], [-950, 130]], false)).toEqual([-1]); // and a sword is as it was
});
it('two real ones, one to each side, both count', () => {
  expect(hand([[-800, 120], [0, 400], [750, 130]])).toEqual([1, -1]);
});
it('a sword is as it was', () => {
  expect(hand([[320, 220]], false)).toEqual([-1]);
});
it('says how far down a push went, in a game of quick moves only', () => {
  const pushed = (from: number, to: number, quick: number | null): SwordInput | undefined => {
    const h = new SwordHand(quick);
    let t = 1000;
    for (let k = 0; k < 60; k++) {
      const moves = k > 30 && k < 52;
      const a = ((from + (to - from) * Math.min(1, Math.max(0, (k - 30) / 20))) * Math.PI) / 360;
      const stab = h.feed({ t: t += 10, q: [Math.cos(a), Math.sin(a), 0, 0], step: 10, g: [0, 0, 0, 0, moves ? 1500 : 0, 0] }, 0).find((i) => i.kind === 'stab');
      if (stab) return stab;
    }
    return undefined;
  };
  expect(pushed(30, 5, 290)).toMatchObject({ kind: 'stab' });
  expect((pushed(30, 5, 290) as { dip: number }).dip).toBeGreaterThan(6);
  expect(Math.abs((pushed(20, 20, 290) as { dip: number }).dip)).toBeLessThan(1);
  expect(pushed(20, 20, null)).not.toHaveProperty('dip');
});
