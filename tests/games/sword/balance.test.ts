import { describe, expect, it } from 'vitest';
import type { Difficulty } from '../../../src/core/game.ts';
import { likeTheUser, play, TRICKS, type Pretend } from './players.ts';
import type { Rng } from '../../../src/core/rng.ts';

const wins = (make: (rng: Rng) => Pretend, level: Difficulty, n: number): { share: number; round: number } => {
  const all = Array.from({ length: n }, (_, i) => play(make, level, 100 + i));
  return { share: all.filter((p) => p.won).length / n, round: all.reduce((a, p) => a + p.sec, 0) / all.reduce((a, p) => a + p.rounds, 0) };
};

describe('the computer with a sword', () => {
  // The script measures many more matches; here only that nothing has moved far.
  it.each([['easy', 0.62, 0.9], ['normal', 0.4, 0.68], ['hard', 0.08, 0.38]] as const)('is as hard as it should be on %s', (level, least, most) => {
    const { share, round } = wins((rng) => likeTheUser(rng, level), level, 100);
    expect(share).toBeGreaterThan(least);
    expect(share).toBeLessThan(most);
    expect(round).toBeGreaterThan(8);
    expect(round).toBeLessThan(75);
  }, 20_000);

  it.each(Object.keys(TRICKS))('is not beaten on Normal by someone who %s', (trick) => {
    expect(wins(TRICKS[trick]!, 'normal', 40).share).toBeLessThan(0.45);
  }, 20_000);

  it.each(Object.keys(TRICKS))('is not beaten on Hard more often than by the pretend player, by someone who %s', (trick) => {
    expect(wins(TRICKS[trick]!, 'hard', 60).share).toBeLessThan(0.2);
  }, 20_000);
});
