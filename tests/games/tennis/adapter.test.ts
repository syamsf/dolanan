import { describe, expect, it } from 'vitest';
import { HARD_HIT, tennisMatch, tennisRules, timingText } from '../../../src/games/tennis/index.ts';
import { Match } from '../../../src/games/tennis/match.ts';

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
    expect(m.view.hudScore).toEqual({ games: [0, 0], points: ['0', '0'], serving: 0 });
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

  it('a hit is hard at 30 m/s or more in a rally, or for a POWER SERVE, and says where the ball was', () => {
    expect(HARD_HIT).toBe(30);
    const seen = { fast: 0, slow: 0, power: 0, serve: 0 };
    for (const seed of [1, 2, 3, 4]) {
      const cfg = { mode: 'singles', controllers: {}, difficulty: 'hard', seed } as const;
      const raw = new Match({ ...cfg, gamesToWin: 1 }); // the same match, before the adapter
      const m = tennisMatch({ ...cfg, length: 1 });
      for (let i = 0; i < 120 * 90 && m.view.winner === null; i++) {
        const r = raw.step(1 / 120).find((e) => e.type === 'hit');
        const e = m.step(1 / 120).find((x) => x.type === 'hit');
        if (r?.type !== 'hit' || e?.type !== 'hit') continue;
        expect(e.pos).toEqual(r.pos);
        const kind = r.serve ? (r.quality === 'perfect' ? 'power' : 'serve') : r.speed >= 30 || r.kind === 'smash' ? 'fast' : 'slow';
        expect(e.hard).toBe(kind === 'power' || kind === 'fast');
        expect(e.label === 'POWER SERVE').toBe(kind === 'power');
        seen[kind]++;
      }
    }
    expect(Math.min(...Object.values(seen))).toBeGreaterThan(0);
  });

  describe('what the view tells the play aids', () => {
    const DT = 1 / 120;
    const solo = (seed: number) => tennisMatch({ mode: 'singles', length: 1, controllers: { 0: 'human', 2: 'ai' }, difficulty: 'normal', seed });

    it('a swing when the contact reaches 0 is perfect: POWER SERVE from the toss, NICE!, SMASH! or GREAT SAVE! in a rally', () => {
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
      expect(labels).toEqual(expect.arrayContaining(['POWER SERVE', 'NICE!', 'SMASH!']));
      expect(labels.filter((l) => !['POWER SERVE', 'NICE!', 'SMASH!', 'GREAT SAVE!'].includes(l))).toEqual([]);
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

    it('warns of a smash only while someone is off balance, and only just before it', () => {
      let warned = 0;
      for (const seed of [1, 2, 3, 4]) {
        const m = solo(seed);
        for (let i = 0; i < 120 * 90 && m.view.winner === null; i++) {
          const c = m.view.contact;
          if (m.view.serveWaitSlot === 0) m.input(0, { kind: 'serveReady' });
          if (c?.slot === 0 && !c.swung && c.inSec <= -0.1) m.input(0, { kind: 'swing', ageSec: 0, power: 0.7, side: 'auto' });
          m.step(DT);
          const { threat, chance } = m.view;
          if (!threat) continue;
          warned++;
          expect(chance).toBe(threat.slot);
          expect(threat.inSec).toBeLessThanOrEqual(0.55);
        }
      }
      expect(warned).toBeGreaterThan(60);
    });
  });
});
