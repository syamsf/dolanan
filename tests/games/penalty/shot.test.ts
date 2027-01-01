import { describe, expect, it } from 'vitest';
import { KEEPER_Z, LINE, P } from '../../../src/games/penalty/rules.ts';
import { aimed, ballAt, bodyAt, crosses, decided, diveTo, fly, spread, type Ball, type Hit } from '../../../src/games/penalty/shot.ts';

const shot = (x: number, y: number, power: number): Ball => ({ ...ballAt(), v: aimed(x, y, power) });
/** On until it is still, and all that it hit. */
function goes(b: Ball, keeper: Parameters<typeof bodyAt> | null = null, fps = 60): Hit[] {
  const all: Hit[] = [];
  for (let i = 0; i < fps * 2; i++) all.push(...fly(b, 1 / fps, keeper && bodyAt(keeper[0], keeper[1], i / fps)));
  return all;
}

describe('the ball', () => {
  it('comes to where it was sent, hard or softly', () => {
    for (const power of [0, 0.3, 0.7, 1]) for (const [x, y] of [[0, 1], [-2.5, 0.3], [2.4, 1.9]] as const) {
      const c = crosses(shot(x, y, power), LINE)!;
      expect(Math.hypot(c.x - x, c.y - y), `${power} ${x} ${y}`).toBeLessThan(0.2); // the softest ones bounce before they get there
    }
  });
  it('is in between the posts and under the bar, and stays in the net', () => {
    for (const [x, y, is] of [[0, 1, true], [2.6, 1.9, true], [3.4, 1, false], [0, 2.7, false]] as const) {
      const b = shot(x, y, 0.5);
      const hits = goes(b);
      expect(b.in, `${x} ${y}`).toBe(is);
      if (!is) continue;
      expect(hits.some((h) => h.is === 'net')).toBe(true);
      expect(b.p.z).toBeGreaterThan(LINE - P.deep);
      expect(Math.abs(b.p.x)).toBeLessThan(P.post);
    }
  });
  it('comes back off the posts and the bar', () => {
    for (const [x, y] of [[P.post, 1], [-P.post, 1], [0, P.bar]] as const) {
      const b = shot(x, y, 0.5);
      expect(goes(b).some((h) => h.is === 'wood')).toBe(true);
      expect(b.in).toBe(false);
    }
  });
  it('is no different at another speed of the picture', () => {
    const at = (fps: number): number => { const b = shot(1.5, 1.2, 0.8); for (let i = 0; i < fps * 0.4; i++) fly(b, 1 / fps, null); return b.p.z; };
    expect(Math.abs(at(30) - at(120))).toBeLessThan(0.05);
  });
});

describe('the keeper', () => {
  it('holds a soft ball that comes straight at them, and a hard one comes off', () => {
    expect(goes(shot(0, 1.05, 0.2), [null, 0, 0]).some((h) => h.is === 'catch')).toBe(true);
    const b = shot(0, 1.05, 0.9);
    const hits = goes(b, [null, 0, 0]);
    expect(hits.some((h) => h.is === 'catch')).toBe(false);
    expect(hits.some((h) => h.is === 'hand' || h.is === 'body')).toBe(true);
    expect(b.in).toBe(false);
  });
  it('reaches a corner in time when they go at once, and not when they go late', () => {
    for (const side of [-1, 1]) for (const [at, is] of [[0, false], [0.45, true]] as const) {
      const b = shot(side * 2.1, 0.7, 0.2);
      const c = crosses(b, KEEPER_Z)!;
      goes(b, [diveTo(0, c.x, c.y, at), 0, 0]);
      expect(b.in, `${side} ${at}`).toBe(is);
    }
  });
  it('gets no further than they can', () => {
    const d = diveTo(0.5, 9, 1, 0);
    expect(d.x).toBeCloseTo(0.5 + P.reach);
    expect(d.side).toBe(1);
    expect(diveTo(0, 0.2, 2, 0).side).toBe(0);
  });
});

it('a shot goes off further the harder it is, and with a leg that shakes', () => {
  expect(spread(0.3, 1)).toBe(P.off);
  expect(spread(1, 1)).toBeGreaterThan(spread(0.7, 1));
  expect(spread(0.3, 3)).toBeGreaterThan(0.2);
});

it('is decided as soon as nobody can catch up, and one by one after that', () => {
  const [x, o] = [true, false];
  expect(decided([[x, x, x], [o, o]], 5)).toBe(null);
  expect(decided([[x, x, x], [o, o, o]], 5)).toBe(0);
  expect(decided([[o, o, o], [x, x, x]], 5)).toBe(1);
  expect(decided([[x, x, o, o, x], [x, x, o, o, x]], 5)).toBe(null);
  expect(decided([[x, x, o, o, x, x], [x, x, o, o, x]], 5)).toBe(null);
  expect(decided([[x, x, o, o, x, x], [x, x, o, o, x, o]], 5)).toBe(0);
  expect(decided([[x, x], [o, o]], 3)).toBe(0);
});
