import { describe, expect, it } from 'vitest';
import type { HitKind } from '../../src/core/game.ts';
import { labelLook, labelPlace, labelSide, labelText, labelX } from '../../src/core/labels.ts';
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
      expect(labelSide(slot, -3, 0)).toBe('right');
      expect(labelSide(slot, 3, 0)).toBe('left');
      expect(labelPlace(slot, v3(1, 0, 5), 'left', 0).x).toBeCloseTo(0.28, 5);
      expect(labelPlace(slot, v3(1, 0, 5), 'right', 0).x).toBeCloseTo(1.72, 5);
    }
  });

  it('look the same to both sides', () => {
    for (const x of [-3, -1, 0, 1, 3]) {
      for (const [near, far] of [[0, 2], [2, 0]] as const) {
        const side = labelSide(near, x, 0);
        expect(labelSide(far, -x, 1)).toBe(side);
        const p = labelPlace(near, v3(x, 0, 5), side, 0);
        const q = labelPlace(far, v3(-x, 0, -5), side, 1);
        expect([q.x, q.y, q.z]).toEqual([-p.x, p.y, -p.z]);
      }
    }
  });

  it('stay in their own half of a split screen', () => {
    const right = { left: 960, right: 1920 };
    expect(labelX(1400, 'left', 200, right)).toBe(1400);
    expect(labelX(1000, 'left', 200, right)).toBe(1160);
    expect(labelX(1850, 'right', 200, right)).toBe(1720);
    expect(labelX(900, 'right', 200, { left: 0, right: 960 })).toBe(760);
  });
});
