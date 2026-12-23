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

  describe('what the view tells the play aids', () => {
    const DT = 1 / 120;
    const solo = (seed: number) => tennisMatch({ mode: 'singles', length: 1, controllers: { 0: 'human', 2: 'ai' }, difficulty: 'normal', seed });

    it('a swing when the contact reaches 0 is perfect: POWER SERVE from the toss, NICE! in a rally', () => {
      const labels: string[] = [];
      for (const seed of [1, 2, 3, 4]) {
        const m = solo(seed);
        let swungAt = -1;
        for (let i = 0; i < 120 * 120 && m.view.winner === null; i++) {
          const c = m.view.contact;
          if (m.view.serveWaitSlot === 0) m.input(0, { kind: 'serveReady' });
          if (c !== null && c.slot === 0 && !c.swung && c.inSec <= 1e-6) {
            expect(c.perfectSec).toBe(m.view.phase === 'toss' ? 0.08 : 0.06);
            m.input(0, { kind: 'swing', ageSec: -c.inSec, power: 0.7, side: 'auto' });
            swungAt = i;
          }
          const hit = m.step(DT).find((e) => e.type === 'hit' && e.slot === 0);
          // The hit comes in that step or the next: the contact can be a rounding error away.
          if (swungAt >= 0 && (hit || i > swungAt)) {
            labels.push(hit?.type === 'hit' ? hit.label : 'none');
            swungAt = -1;
          }
        }
      }
      expect(new Set(labels)).toEqual(new Set(['POWER SERVE', 'NICE!']));
    });

    it('the landing is the first bounce, and is gone after it', () => {
      let checked = 0;
      for (const seed of [1, 2, 3, 4]) {
        const m = solo(seed);
        let hitter: 0 | 1 | null = null; // of the shot in flight, until its first bounce
        let landing = m.view.landing;
        for (let i = 0; i < 120 * 60 && m.view.winner === null; i++) {
          if (m.view.serveWaitSlot === 0) m.input(0, { kind: 'serveReady' });
          const c = m.view.contact;
          if (c?.slot === 0 && !c.swung && c.inSec <= 1e-6) m.input(0, { kind: 'swing', ageSec: 0, power: 0.7, side: 'auto' });
          const events = m.step(DT);
          const hit = events.find((e) => e.type === 'hit');
          const bounce = events.find((e) => e.type === 'fx' && e.name === 'bounce');
          if (bounce?.type === 'fx' && hitter !== null && !hit) {
            const at = bounce.pos!;
            if ((at.z >= 0 ? 0 : 1) === hitter) expect(landing).toBeNull();
            else {
              expect(landing!.team).toBe(hitter === 0 ? 1 : 0);
              expect(Math.hypot(at.x - landing!.pos.x, at.z - landing!.pos.z)).toBeLessThan(0.01);
              checked++;
            }
            expect(m.view.landing).toBeNull();
            hitter = null;
          }
          if (hit?.type === 'hit') hitter = hit.slot < 2 ? 0 : 1;
          landing = m.view.landing;
        }
      }
      expect(checked).toBeGreaterThan(15);
    });

    it('never warns of a smash', () => {
      const m = tennisMatch({ mode: 'singles', length: 1, controllers: {}, difficulty: 'hard', seed: 3 });
      for (let i = 0; i < 120 * 40; i++) {
        m.step(DT);
        expect(m.view.threat).toBeNull();
      }
    });
  });
});
