import { describe, expect, it } from 'vitest';
import { Sfx, crowdGain } from '../../src/core/audio.ts';

describe('crowdGain', () => {
  it('rests at today\'s level, rises with a rally from the third hit, and tops out at the twelfth', () => {
    expect(crowdGain(0)).toBe(0.035);
    expect(crowdGain(2)).toBe(0.035);
    expect(crowdGain(3)).toBeGreaterThan(0.035);
    expect(crowdGain(7)).toBeGreaterThan(crowdGain(4));
    expect(crowdGain(12)).toBeCloseTo(0.09, 9);
    expect(crowdGain(40)).toBeCloseTo(0.09, 9);
  });
});

it('makes no sound, and no fuss, before the first click', () => {
  const sfx = new Sfx();
  for (const cue of ['bounce', 'net', 'cheer', 'roll', 'stopRoll', 'gutter', 'tense', { pins: 7 }, { crash: 0.5 }, { fanfare: 3 }] as const) expect(() => sfx.cue(cue)).not.toThrow();
  expect(() => sfx.stopRoll()).not.toThrow();
});
