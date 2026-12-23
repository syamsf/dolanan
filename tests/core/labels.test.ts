import { describe, expect, it } from 'vitest';
import type { HitKind } from '../../src/core/game.ts';
import { labelLook, labelPlace, labelSide, labelText } from '../../src/core/labels.ts';
import { v3 } from '../../src/core/vec.ts';

const hit = (quality: 'perfect' | 'good' | 'weak', hard = false, kind?: HitKind) =>
  ({ type: 'hit', slot: 0, quality, label: '', hard, pos: v3(0, 2, 5), ...(kind ? { kind } : {}) }) as const;

describe('labels', () => {
  it('are shown as words, not capitals', () => {
    expect(labelText('GREAT SAVE!')).toBe('Great save!');
    expect(labelText('')).toBe('');
  });

  it('a special hit has its own look, any other goes by how well it was hit', () => {
    expect(labelLook(hit('good', false, 'drop'))).toBe('drop');
    expect(labelLook(hit('perfect', false, 'save'))).toBe('save');
    expect(labelLook(hit('weak', false, 'offBalance'))).toBe('offBalance');
    expect(labelLook(hit('perfect', true, 'smash'))).toBe('hard');
    expect(labelLook(hit('good', true, 'smash'))).toBe('good');
    expect(labelLook(hit('perfect', true))).toBe('hard'); // tennis has no kinds
    expect(labelLook(hit('weak'))).toBe('weak');
  });

  it('start beside the player and never run over a near side line', () => {
    for (const slot of [0, 2]) {
      expect(labelSide(slot, -3)).toBe('right');
      expect(labelSide(slot, 3)).toBe('left');
      expect(labelPlace(slot, v3(1, 0, 5), 'left').x).toBeCloseTo(0.28, 5);
      expect(labelPlace(slot, v3(1, 0, 5), 'right').x).toBeCloseTo(1.72, 5);
    }
  });
});
