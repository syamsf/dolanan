import { expect, it } from 'vitest';
import { idle } from '../../src/core/render/figure/idle.ts';

it('is a sound pose in every mood, at any time', () => {
  for (const mood of [null, 'cheer', 'droop'] as const) {
    for (let t = 0; t < 6; t += 0.13) {
      const { want, bob } = idle(t, mood, t);
      expect([...want, bob].every(Number.isFinite), `${mood} at ${t}`).toBe(true);
    }
  }
});

it('hops only for joy, and calms down', () => {
  const highest = (mood: 'cheer' | 'droop' | null, from: number): number =>
    Math.max(...Array.from({ length: 100 }, (_, i) => idle(from + i / 60, mood, from + i / 60).bob));
  expect(highest(null, 0)).toBe(0);
  expect(highest('droop', 0)).toBe(0);
  expect(highest('cheer', 0)).toBeGreaterThan(0.15);
  expect(highest('cheer', 5)).toBeLessThan(highest('cheer', 0) / 2);
});
