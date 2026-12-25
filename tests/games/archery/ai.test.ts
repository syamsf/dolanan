import { expect, it } from 'vitest';
import { simulateArcher } from '../../../scripts/archerySim.ts';
import type { Difficulty } from '../../../src/core/game.ts';
import { createRng } from '../../../src/core/rng.ts';
import { ARCHERY_AI, rightAim, shotFor } from '../../../src/games/archery/ai.ts';
import { course, shoot } from '../../../src/games/archery/course.ts';
import { outcome } from '../../../src/games/archery/outcome.ts';
import { airOf, windAt } from '../../../src/games/archery/wind.ts';

it('knows the aim for a 10 on the usual target, in every wind, wherever it is', () => {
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

/** What it shoots without any mistakes. */
const SURE = { hand: 1e-6, judge: 0, waits: { often: 0, most: 0 } };

it('would score the most that is left everywhere, if its hand were still', () => {
  const kinds = new Set<string>();
  for (let seed = 0; seed < 150; seed++) {
    const all = course(seed, 4);
    const airs = airOf(seed, all);
    all.forEach((t, i) => {
      kinds.add(t.kind);
      const popped: number[] = [];
      const points = [2, 5.3, 9.1].map((since) => {
        const moment = { clock: seed + since, since, air: airs[i]! };
        const o = outcome({ ...shotFor(t, moment, popped, SURE, createRng(1)), wind: windAt(airs[i]!, since) }, t, moment, popped, null);
        if (o.balloon !== null) popped.push(o.balloon);
        return o.points;
      });
      expect(points, `seed ${seed}, ${t.kind}`).toEqual(t.balloons ? [10, 8, 8] : [10, 10, 10]);
    });
  }
  expect(kinds.size).toBe(5);
});

it('goes for the balloons that it can hit', () => {
  const t = course(Array.from({ length: 99 }, (_, i) => i).find((s) => course(s, 2)[1]!.kind === 'balloons')!, 2)[1]!;
  const air = airOf(1, [t])[0]!;
  const shots = (level: Difficulty): string[] => Array.from({ length: 300 }, (_, i) => {
    const moment = { clock: 1, since: 1, air };
    return outcome({ ...shotFor(t, moment, [], ARCHERY_AI[level], createRng(i)), wind: windAt(air, 1) }, t, moment, [], null);
  }).map((o) => String(o.points));
  const most = (all: string[]): string => ['5', '8', '10'].sort((a, b) => all.filter((x) => x === b).length - all.filter((x) => x === a).length)[0]!;
  expect(most(shots('easy'))).toBe('5');
  expect(most(shots('hard'))).not.toBe('5');
});

/** The computer's average over games of 9 arrows. */
const average = (level: Difficulty, games: number): number =>
  Array.from({ length: games }, (_, seed) => simulateArcher(seed, 3, ARCHERY_AI[level])).flat().reduce((sum, s) => sum + s.counts, 0) / games;

it.each([['easy', 50], ['normal', 70], ['hard', 82]] as const)('averages on %s about %i of 100', (level, points) => {
  expect(Math.abs(average(level, 1000) - points)).toBeLessThan(3);
});
