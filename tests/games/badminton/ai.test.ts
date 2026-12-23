import { describe, expect, it } from 'vitest';
import { createRng } from '../../../src/core/rng.ts';
import { B_AI, planAiServe, planAiShot } from '../../../src/games/badminton/ai.ts';

const share = (d: 'easy' | 'normal' | 'hard', y: number, shot: string): number => {
  const rng = createRng(7);
  let n = 0;
  for (let i = 0; i < 200; i++) if (planAiShot(d, rng, y, 4).shot === shot) n++;
  return n / 200;
};

describe('badminton AI', () => {
  it('smashes high shuttles by difficulty', () => {
    expect(share('hard', 2.6, 'smash')).toBeGreaterThanOrEqual(0.7);
    expect(share('easy', 2.6, 'smash')).toBeLessThanOrEqual(0.35);
  });

  it('picks shot families by contact height', () => {
    const rng = createRng(3);
    for (let i = 0; i < 100; i++) {
      expect(['drive', 'drop', 'lift']).toContain(planAiShot('normal', rng, 1.5, 4).shot);
      expect(['lift', 'drop']).toContain(planAiShot('normal', rng, 0.5, 4).shot);
      expect(['smash', 'clear', 'drop']).toContain(planAiShot('normal', rng, 2.0, 4).shot);
      expect(['smash', 'drop']).toContain(planAiShot('normal', rng, 2.0, 4, true).shot);
    }
  });

  it('drives less at the easier levels: a drive comes too fast for most people', () => {
    expect(share('easy', 1.5, 'drive')).toBeLessThan(0.2);
    expect(share('normal', 1.5, 'drive')).toBeLessThan(0.35);
    expect(share('hard', 1.5, 'drive')).toBeGreaterThan(0.65);
  });

  it('does not play a flat shot from below the tape close to the net', () => {
    const rng = createRng(3);
    for (let i = 0; i < 100; i++) expect(['lift', 'drop']).toContain(planAiShot('normal', rng, 1.4, 0.8).shot);
  });

  it('keeps power in the difficulty range', () => {
    const rng = createRng(5);
    for (let i = 0; i < 100; i++) {
      const { power } = planAiShot('easy', rng, 1.5, 4);
      expect(power).toBeGreaterThanOrEqual(B_AI.easy.power[0]);
      expect(power).toBeLessThanOrEqual(B_AI.easy.power[1]);
    }
  });

  it('serves by difficulty', () => {
    const rng = createRng(11);
    for (let i = 0; i < 50; i++) expect(planAiServe('easy', rng)).toBe('serveLong');
    const hard = Array.from({ length: 400 }, () => planAiServe('hard', rng));
    const short = hard.filter((s) => s === 'serveShort').length / 400;
    expect(short).toBeGreaterThan(0.6);
    expect(short).toBeLessThan(0.8);
  });
});

describe('the AI levels', () => {
  it('each level is better than the one before in every way', () => {
    const { easy, normal, hard } = B_AI;
    for (const [worse, better] of [[easy, normal], [normal, hard]] as const) {
      expect(better.sigma).toBeLessThan(worse.sigma);
      expect(better.reaction).toBeLessThan(worse.reaction);
      expect(better.speed).toBeGreaterThan(worse.speed);
      expect(better.smash).toBeGreaterThan(worse.smash);
      expect(better.punish).toBeGreaterThan(worse.punish);
      expect(better.fooled).toBeLessThan(worse.fooled);
      expect(better.drive).toBeGreaterThan(worse.drive);
    }
  });
});
