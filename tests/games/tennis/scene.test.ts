import { describe, expect, it } from 'vitest';
import { tennisMatch } from '../../../src/games/tennis/index.ts';
import { createTennisScene } from '../../../src/games/tennis/render/scene.ts';
import { soloFraming } from '../framing.ts';

describe('tennis solo camera', () => {
  it('keeps the player, head to feet, and the timing ring on screen in every frame', () => {
    const matches = [1, 2, 3, 4, 5, 6].map((seed) =>
      tennisMatch({ mode: 'singles', length: 2, controllers: { 0: 'human', 2: 'ai' }, difficulty: seed % 2 ? 'normal' : 'hard', seed }));
    const f = soloFraming(createTennisScene(), matches, 90);
    expect(f.frames).toBeGreaterThan(10000);
    expect(f.contacts).toBeGreaterThan(1000);
    expect(f).toMatchObject({ feet: f.frames, head: f.frames, contact: f.contacts });
  });
});
