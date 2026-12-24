import { describe, expect, it } from 'vitest';
import { tennisMatch } from '../../../src/games/tennis/index.ts';
import { createTennisScene } from '../../../src/games/tennis/render/scene.ts';
import { doublesFraming, furthest, halfFraming, soloFraming } from '../framing.ts';

describe('tennis solo camera', () => {
  it('keeps the player, head to feet, and the timing ring on screen in every frame', () => {
    const matches = [1, 2, 3, 4, 5, 6].map((seed) =>
      tennisMatch({ mode: 'singles', length: 2, controllers: { 0: 'human', 2: 'ai' }, difficulty: seed % 2 ? 'normal' : 'hard', seed }));
    const f = soloFraming(createTennisScene(), matches, 90);
    expect(f.frames).toBeGreaterThan(10000);
    expect(f.contacts).toBeGreaterThan(1000);
    expect(f).toMatchObject({ feet: f.frames, head: f.frames, contact: f.contacts });
  });

  it.each(['singles', 'doubles'] as const)('on a split screen both sides see their own players and the timing ring in every frame: %s', (mode) => {
    const slots = mode === 'singles' ? [0, 2] : [0, 1, 2, 3];
    // Every other match is one person against hard hitters, who push them deeper and wider than people do.
    const controllers = (seed: number) => Object.fromEntries(slots.map((s) => [s, seed % 2 || s === 0 ? 'human' as const : 'ai' as const]));
    const matches = [1, 2, 3, 4].map((seed) => tennisMatch({ mode, length: 2, controllers: controllers(seed), difficulty: 'hard', seed }));
    for (const f of halfFraming(createTennisScene(), matches, 90)) {
      expect(f.frames).toBeGreaterThan(10000);
      expect(f.contacts).toBeGreaterThan(1000);
      expect(f).toMatchObject({ feet: f.frames, head: f.frames, contact: f.contacts });
    }
  });
});

it('the doubles camera keeps all four tennis players on screen', () => {
  const matches = [1, 2, 3, 4].map((seed) =>
    tennisMatch({ mode: 'doubles', length: 2, controllers: { 0: 'human' }, difficulty: seed % 2 ? 'normal' : 'hard', seed }));
  expect(doublesFraming(createTennisScene(), matches, 60)).toBe(1);
});

it('tennis players never reach the boards, however hard they are pushed back', () => {
  const matches = [1, 2, 3, 4, 5, 6, 7, 8].map((seed) =>
    tennisMatch({ mode: 'singles', length: 2, controllers: { 0: 'human' }, difficulty: seed % 2 ? 'easy' : 'hard', seed }));
  const { x, far } = furthest(matches, 90);
  expect(far).toBeGreaterThan(18); // they really are pushed deep
  const root = createTennisScene().root;
  expect(-root.getObjectByName('board-far')!.position.z).toBeGreaterThan(far + 0.5);
  expect(root.getObjectByName('board-right')!.position.x).toBeGreaterThan(x + 1);
});
