import { describe, expect, it } from 'vitest';
import { createRng } from '../../../src/core/rng.ts';
import { coverFor, CUTS, nextCut, nextGuard, SWORD_AI } from '../../../src/games/sword/ai.ts';
import { facing, judge, lineOf } from '../../../src/games/sword/rules.ts';

const share = (n: number, of: () => boolean): number => Array.from({ length: n }, of).filter(Boolean).length / n;

describe('the computer\u2019s guard', () => {
  it('is always another one', () => {
    const rng = createRng(1);
    let now = 90;
    for (let i = 0; i < 400; i++) {
      const next = nextGuard(now, i % 2 ? [0, 0, 0] : [], SWORD_AI.hard, rng);
      expect(next).not.toBe(now);
      expect([0, 45, 90, 135]).toContain(next);
      now = next;
    }
  });
  it('answers the swing the other one likes best, as often as it learns', () => {
    for (const [skill, least, most] of [[SWORD_AI.easy, 0.28, 0.39], [SWORD_AI.normal, 0.62, 0.72], [SWORD_AI.hard, 0.62, 0.72]] as const) {
      const rng = createRng(2);
      // Liked: up to the right (45), with an odd one among them. From here that is 135, and 45 stops it.
      const got = share(4000, () => nextGuard(90, [45, 50, 0, 40, 44], skill, rng) === 45);
      expect(judge(45, facing(45))).toBe('blocked');
      expect(got).toBeGreaterThan(least);
      expect(got).toBeLessThan(most);
    }
  });
});

describe('the computer\u2019s cut', () => {
  it('can always be stopped by holding the sword as the yellow line says', () => {
    for (const c of CUTS) expect(judge(facing(lineOf(c.x, c.y)), coverFor(c))).toBe('blocked');
  });
  it('mostly comes where the guard is open', () => {
    for (const [skill, sees] of [[SWORD_AI.easy, 0.5], [SWORD_AI.normal, 0.75], [SWORD_AI.hard, 0.9]] as const) {
      const rng = createRng(3);
      const got = share(4000, () => { const c = nextCut(90, skill, rng); return c.x === 0; });
      expect(got).toBeCloseTo(sees + (1 - sees) / 5, 1); // only straight down is open past an upright sword
    }
  });
  it('may be any one when there is no guard', () => {
    const rng = createRng(4);
    expect(new Set(Array.from({ length: 200 }, () => CUTS.indexOf(nextCut(null, SWORD_AI.hard, rng) as never))).size).toBe(5);
  });
});
