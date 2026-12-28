import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CLIPS, GUIDE_SIZE, KIND, PAINT, guideFile, PHONE_CLIPS, type ClipId } from '../../src/core/guide/clips.ts';
import { GAMES } from '../../src/games/index.ts';
import { JOBS } from '../../src/games/shell/moves.ts';
import { NINE } from '../../src/games/shell/rules.ts';

const ids = Object.keys(CLIPS) as ClipId[];
const times = Array.from({ length: 101 }, (_, i) => i / 100);

describe('moving pictures of how to hold the phone', () => {
  it.each(ids)('%s: the same parts in every picture, so that the phone can fill in between them', (id) => {
    const parts = (t: number): string => JSON.stringify(CLIPS[id].at(t).map((p) => [p[0], p[1], p[3], p.length]));
    for (const t of times) expect(parts(t)).toBe(parts(0));
  });

  it.each(ids)('%s: everything that is seen stays inside the frame', (id) => {
    for (const t of times) for (const [kind, , alpha, , ...at] of CLIPS[id].at(t)) {
      expect(at.every(Number.isFinite)).toBe(true);
      if (alpha < 0.1) continue;
      for (let i = 0; i + 1 < (kind === KIND.dot ? 2 : at.length); i += 2) {
        expect(at[i]!, `x at ${t}`).toBeGreaterThanOrEqual(-60);
        expect(at[i]!, `x at ${t}`).toBeLessThanOrEqual(GUIDE_SIZE.w);
        expect(at[i + 1]!, `y at ${t}`).toBeGreaterThanOrEqual(0);
        expect(at[i + 1]!, `y at ${t}`).toBeLessThanOrEqual(GUIDE_SIZE.h + 30); // the sleeve of the close hand
      }
    }
  });

  it.each(ids)('%s: goes round without a jump', (id) => {
    const [a, b] = [CLIPS[id].at(0), CLIPS[id].at(0.999)];
    a.forEach((p, n) => p.slice(4).forEach((v, i) => {
      if (Math.max(p[2], b[n]![2]) > 0.1) expect(Math.abs(v - (b[n]![i + 4] as number))).toBeLessThan(3);
    }));
  });

  it('the phone turns over to show its back', () => {
    const screen = (t: number): number => CLIPS.sides.at(t).find((p) => p[1] === PAINT.screen)![2];
    expect(screen(0.1)).toBe(1);
    expect(screen(0.6)).toBe(0);
  });

  it('every sport has pictures', () => {
    for (const g of GAMES) expect(g.guide?.length, g.id).toBeGreaterThan(0);
  });

  it('the phone app has one of each movement at the table', () => {
    // Those of the twelve come with their movements on the phone.
    for (const part of [...JOBS.filter((j) => j === 'pump' || NINE.includes(j)), 'flame'] as const) expect(PHONE_CLIPS).toContain(part);
  });

  it('the phone app has the newest ones (npm run guide)', () => {
    expect(readFileSync('android/app/src/main/res/raw/guide.json', 'utf8')).toBe(guideFile());
  });
});
