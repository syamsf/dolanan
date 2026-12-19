import { describe, expect, it } from 'vitest';
import { tennisMatch, tennisRules, timingText } from '../../../src/games/tennis/index.ts';

describe('timingText', () => {
  it('NICE! for perfect, EARLY / LATE otherwise', () => {
    expect(timingText('perfect', 'ontime')).toBe('NICE!');
    expect(timingText('perfect', 'early')).toBe('NICE!');
    expect(timingText('good', 'early')).toBe('EARLY');
    expect(timingText('weak', 'late')).toBe('LATE');
  });
  it('an on-time swing that was still weak was on the wrong side', () => {
    expect(timingText('weak', 'ontime')).toBe('WRONG SIDE');
  });
});

describe('tennis adapter', () => {
  it('maps a human serve wait to serveWaitSlot and the toss style', () => {
    const m = tennisMatch({ mode: 'singles', length: 1, controllers: { 0: 'human', 2: 'ai' }, difficulty: 'normal', seed: 1 });
    expect(tennisRules.serve).toBe('toss');
    expect(m.view.serveWaitSlot).toBe(0);
    expect(m.view.atServeBoundary).toBe(true);
    expect(m.view.hudScore).toEqual([expect.any(String), expect.any(String)]);
  });
  it('an AI-only match emits labelled hits, bounce fx and finishes with a winner', () => {
    const m = tennisMatch({ mode: 'doubles', length: 1, controllers: {}, difficulty: 'hard', seed: 7 });
    const seen = new Set<string>();
    let hitLabel = '';
    for (let i = 0; i < 240 * 600 && m.view.winner === null; i++) {
      for (const e of m.step(1 / 240)) {
        seen.add(e.type === 'fx' ? `fx:${e.name}` : e.type);
        if (e.type === 'hit' && !hitLabel) hitLabel = e.label;
      }
    }
    expect(seen).toContain('fx:bounce');
    expect(seen).toContain('point');
    expect(seen).toContain('match');
    expect(hitLabel.length).toBeGreaterThan(0);
    expect(m.view.winner).not.toBeNull();
  });
});
