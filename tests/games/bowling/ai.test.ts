import { beforeAll, expect, it } from 'vitest';
import { createRng } from '../../../src/core/rng.ts';
import { BOWL_AI, aimAt } from '../../../src/games/bowling/ai.ts';
import { LIMITS, loadPhysics, playOut } from '../../../src/games/bowling/lane.ts';

const FULL = Array<boolean>(10).fill(true);
const EXACT = { place: 0, angle: 0, spin: 0, speed: 0 };

beforeAll(loadPhysics);

it('strikes when nothing goes wrong, straight and curved, from either side', () => {
  for (const curve of [0, 1]) {
    for (let seed = 1; seed <= 4; seed++) expect(playOut(FULL, aimAt(FULL, { ...EXACT, curve }, createRng(seed))), `curve ${curve} seed ${seed}`).toEqual(FULL.map(() => false));
  }
});

it('fells any single pin when nothing goes wrong', () => {
  FULL.forEach((_, i) => {
    const up = FULL.map((_, k) => k === i);
    expect(playOut(up, aimAt(up, { ...EXACT, curve: 1 }, createRng(1))), `pin ${i + 1}`).toEqual(FULL.map(() => false));
  });
});

it('picks the same throw from the same luck, within what a player can do', () => {
  expect(aimAt(FULL, BOWL_AI.normal, createRng(5))).toEqual(aimAt(FULL, BOWL_AI.normal, createRng(5)));
  const rng = createRng(3);
  for (let n = 0; n < 500; n++) {
    const t = aimAt(FULL.map(() => rng() > 0.6), { place: 1, angle: 1, spin: 40, speed: 9, curve: 0.5 }, rng);
    expect(Math.abs(t.x)).toBeLessThanOrEqual(LIMITS.x);
    expect(Math.abs(t.angle)).toBeLessThanOrEqual(LIMITS.angle);
    expect(Math.abs(t.spin)).toBeLessThanOrEqual(LIMITS.spin);
    expect(t.speed).toBeGreaterThanOrEqual(LIMITS.slowest);
    expect(t.speed).toBeLessThanOrEqual(LIMITS.fastest);
  }
});
