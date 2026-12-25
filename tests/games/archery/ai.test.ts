import { expect, it } from 'vitest';
import { simulateArcher } from '../../../scripts/archerySim.ts';
import type { Difficulty } from '../../../src/core/game.ts';
import { ARCHERY_AI, rightAim } from '../../../src/games/archery/ai.ts';
import { course, shoot } from '../../../src/games/archery/course.ts';

it('knows the aim for a 10 on every target, in every wind, wherever the target is', () => {
  for (let seed = 0; seed < 200; seed++) {
    const clock = seed * 0.37;
    for (const t of course(seed, 4)) {
      for (const wind of [0, 2, -4, 7]) {
        const hit = shoot({ aim: rightAim(t, wind, clock), pull: 1, wind }, t, clock);
        expect(hit?.points).toBe(10);
        expect(Math.hypot(hit!.dx, hit!.dy)).toBeLessThan(0.01);
      }
    }
  }
});

/** The computer's average over games of 9 arrows. */
const average = (level: Difficulty, games: number): number =>
  Array.from({ length: games }, (_, seed) => simulateArcher(seed, 3, ARCHERY_AI[level])).flat().reduce((sum, s) => sum + s.points, 0) / games;

it.each([['easy', 45], ['normal', 63], ['hard', 74]] as const)('averages on %s about %i of 90', (level, points) => {
  expect(Math.abs(average(level, 1000) - points)).toBeLessThan(3);
});
