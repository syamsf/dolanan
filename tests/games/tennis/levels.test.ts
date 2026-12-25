import { describe, expect, it } from 'vitest';
import { tennisRules } from '../../../src/games/tennis/index.ts';
import { USUAL } from '../../../scripts/simPlayer.ts';
import { share } from '../levels.ts';

/** Meant to be 71%, 45 to 50% and 18% of the points: the rest is room for chance. */
describe('the tennis levels, for the people of the stored matches', () => {
  const of = (difficulty: 'easy' | 'normal' | 'hard', pair = false): number => share(tennisRules, 2, difficulty, USUAL, 24, pair);

  it('Easy is a win, Normal an even match, and Hard is hard', () => {
    const [easy, normal, hard] = [of('easy'), of('normal'), of('hard')];
    expect(easy).toBeGreaterThan(0.64);
    expect(easy).toBeLessThan(0.8);
    expect(normal).toBeGreaterThan(0.41);
    expect(normal).toBeLessThan(0.55);
    expect(hard).toBeGreaterThan(0.11);
    expect(hard).toBeLessThan(0.25);
  }, 30_000);

  it('so it is for one person with two players', () => {
    const [easy, normal, hard] = [of('easy', true), of('normal', true), of('hard', true)];
    expect(easy).toBeGreaterThan(0.42);
    expect(normal).toBeLessThan(easy);
    expect(normal).toBeGreaterThan(0.22);
    expect(hard).toBeLessThan(normal);
  }, 30_000);
});
