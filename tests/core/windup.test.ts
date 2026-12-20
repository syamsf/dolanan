import { describe, expect, it } from 'vitest';
import { WINDUP_HOLD_S, WINDUP_MS, mayBeWindUp, supersedes } from '../../src/core/windup.ts';

describe('a swing superseding its wind-up', () => {
  const windUp = { ms: 0, side: 'back', power: 0.3 } as const;

  it('a stronger, opposite swing soon after replaces the wind-up', () => {
    expect(supersedes(windUp, { ms: 300, side: 'fore', power: 0.9 })).toBe(true);
    expect(supersedes(windUp, { ms: WINDUP_MS, side: 'fore', power: 0.31 })).toBe(true);
  });

  it('never when weaker or as strong: that is the arm coming back', () => {
    expect(supersedes(windUp, { ms: 300, side: 'fore', power: 0.3 })).toBe(false);
    expect(supersedes(windUp, { ms: 300, side: 'fore', power: 0.1 })).toBe(false);
  });

  it('never on the same side, too late, or out of order', () => {
    expect(supersedes(windUp, { ms: 300, side: 'back', power: 0.9 })).toBe(false);
    expect(supersedes(windUp, { ms: WINDUP_MS + 1, side: 'fore', power: 0.9 })).toBe(false);
    expect(supersedes(windUp, { ms: -10, side: 'fore', power: 0.9 })).toBe(false);
  });

  it('never for keyboard swings, which have no side', () => {
    expect(supersedes({ ms: 0, side: 'auto', power: 0.3 }, { ms: 300, side: 'fore', power: 0.9 })).toBe(false);
    expect(supersedes(windUp, { ms: 300, side: 'auto', power: 0.9 })).toBe(false);
  });

  it('the window is 600 ms and a held swing waits 0.15 s past its moment', () => {
    expect(WINDUP_MS).toBe(600);
    expect(WINDUP_HOLD_S).toBe(0.15);
  });

  it('only a phone swing short of full power may be a wind-up worth holding', () => {
    expect(mayBeWindUp('back', 0.3)).toBe(true);
    expect(mayBeWindUp('fore', 0.99)).toBe(true);
    expect(mayBeWindUp('fore', 1)).toBe(false); // nothing stronger can follow it
    expect(mayBeWindUp('auto', 0.3)).toBe(false); // keyboard swings are struck at once
  });
});
