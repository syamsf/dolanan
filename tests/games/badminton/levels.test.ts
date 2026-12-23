import { describe, expect, it } from 'vitest';
import { RECORDED, simulateMatch } from '../../../scripts/simPlayer.ts';
import type { Difficulty } from '../../../src/core/game.ts';
import { badmintonRules } from '../../../src/games/badminton/index.ts';

/** Share of the points won by a player like the one in the first recorded matches. */
function share(difficulty: Difficulty): number {
  const points = [0, 0];
  for (let seed = 1; seed <= 10; seed++) {
    const r = simulateMatch({ game: badmintonRules, length: 11, difficulty, pair: false, player: RECORDED, drops: 0, seed })!;
    r.points.forEach((p, team) => (points[team]! += p));
  }
  return points[0]! / (points[0]! + points[1]!);
}

describe('the badminton levels, for a player like the first one recorded', () => {
  it('Normal is close to even, Easy is easier and Hard much harder', () => {
    const [easy, normal, hard] = [share('easy'), share('normal'), share('hard')];
    expect(normal).toBeGreaterThan(0.36);
    expect(normal).toBeLessThan(0.55);
    expect(easy).toBeGreaterThan(normal);
    expect(hard).toBeLessThan(0.2);
  }, 30_000);
});
