import { describe, expect, it } from 'vitest';
import { AI, planAiServe, planAiSwing, type Difficulty } from '../../../src/games/tennis/ai.ts';
import { createRng } from '../../../src/core/rng.ts';

const sd = (xs: number[]): number => {
  const m = xs.reduce((a, b) => a + b, 0) / xs.length;
  return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / xs.length);
};
const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;
const plans = (d: Difficulty, z: number, n = 500) => {
  const rng = createRng(7);
  return Array.from({ length: n }, () => planAiSwing(d, rng, z));
};

describe('ai', () => {
  it('easy timing spread is wider than hard', () => {
    expect(sd(plans('easy', 8).map((p) => p.timingOffset))).toBeGreaterThan(
      sd(plans('hard', 8).map((p) => p.timingOffset)),
    );
  });

  it('hard AI attacks short balls', () => {
    expect(mean(plans('hard', 4).map((p) => p.power))).toBeGreaterThan(
      mean(plans('hard', 11).map((p) => p.power)),
    );
  });

  it('power never exceeds 0.9 and easy only hits flat/topspin', () => {
    for (const d of ['easy', 'normal', 'hard'] as const) {
      for (const p of plans(d, 3)) expect(p.power).toBeLessThanOrEqual(0.9);
    }
    for (const p of plans('easy', 8)) expect(['flat', 'topspin']).toContain(p.shot);
    expect(plans('hard', 8).some((p) => p.shot === 'lob')).toBe(true);
    expect(plans('hard', 8).some((p) => p.shot === 'slice')).toBe(true);
  });

  it('goes for clean timing when stretched, and mostly smashes a weak lob', () => {
    const rng = createRng(3);
    const many = (weak: boolean, stretched: boolean) => Array.from({ length: 400 }, () => planAiSwing('hard', rng, 8, weak, stretched));
    expect(sd(many(false, true).map((p) => p.timingOffset))).toBeLessThan(0.045);
    expect(sd(many(false, false).map((p) => p.timingOffset))).toBeGreaterThan(0.07);
    expect(many(true, false).filter((p) => p.smash).length / 400).toBeCloseTo(AI.hard.punish, 1);
    expect(many(false, false).some((p) => p.smash)).toBe(false);
  });

  it('reaction delay and run speed per difficulty', () => {
    expect([AI.easy.reaction, AI.normal.reaction, AI.hard.reaction]).toEqual([0.35, 0.22, 0.12]);
    expect([AI.easy.speed, AI.normal.speed, AI.hard.speed]).toEqual([5.0, 6.1, 6.5]);
  });

  it('planAiServe uses the difficulty power range, 0.8 s delay', () => {
    const rng = createRng(3);
    for (let i = 0; i < 100; i++) {
      const s = planAiServe('normal', rng);
      expect(s.power).toBeGreaterThanOrEqual(AI.normal.power[0]);
      expect(s.power).toBeLessThanOrEqual(AI.normal.power[1]);
      expect(s.delay).toBe(0.8);
    }
    const hard = Array.from({ length: 200 }, () => planAiServe('hard', rng).power);
    expect(Math.max(...hard)).toBeLessThanOrEqual(0.9);
  });
});
