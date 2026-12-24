import { expect, it } from 'vitest';
import { createRng } from '../../../src/core/rng.ts';
import type { Difficulty } from '../../../src/core/game.ts';
import { aimFor, ARCHERY_AI, rightAim } from '../../../src/games/archery/ai.ts';
import { ARROWS, course, shoot } from '../../../src/games/archery/course.ts';

it('knows the aim for a 10 on every target, in every wind, wherever the target is', () => {
  for (let seed = 0; seed < 200; seed++) {
    const clock = seed * 0.37;
    for (const t of course(seed, 4)) {
      for (const wind of t.winds) {
        const hit = shoot({ aim: rightAim(t, wind, clock), pull: 1, wind }, t, clock);
        expect(hit?.points).toBe(10);
        expect(Math.hypot(hit!.dx, hit!.dy)).toBeLessThan(0.01);
      }
    }
  }
});

/** The computer's average over games of 9 arrows. */
function average(level: Difficulty, games: number): number {
  let sum = 0;
  for (let seed = 0; seed < games; seed++) {
    const rng = createRng(1000 + seed);
    course(seed, 3).forEach((t, k) => {
      for (let i = 0; i < ARROWS; i++) {
        const [wind, clock] = [t.winds[i]!, k * 20 + i * 3];
        sum += shoot({ aim: aimFor(t, wind, clock, ARCHERY_AI[level], rng), pull: 1, wind }, t, clock)?.points ?? 0;
      }
    });
  }
  return sum / games;
}

it.each([['easy', 45], ['normal', 70], ['hard', 80]] as const)('averages on %s about %i of 90', (level, points) => {
  expect(Math.abs(average(level, 1000) - points)).toBeLessThan(3);
});
