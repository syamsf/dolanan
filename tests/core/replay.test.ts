import { describe, expect, it } from 'vitest';
import { REPLAY, replayClock, Replays } from '../../src/core/replay.ts';
import { v3 } from '../../src/core/vec.ts';

describe('the clock of a replay', () => {
  it.each([0.06, 0.2, 0.22, 0.35, 0.8, 1.5, 3, 5])('goes from before the hit to after the landing of a flight of %s s, never back, in at most 3 s', (flight) => {
    const c = replayClock(flight);
    expect(c.sec).toBeLessThanOrEqual(3 + 1e-9);
    const at = Array.from({ length: 1001 }, (_, i) => c.at((c.sec * i) / 1000));
    expect(at[0]).toBeCloseTo(-REPLAY.before, 9);
    expect(at.at(-1)).toBeCloseTo(flight + REPLAY.past, 9);
    const speed = at.slice(1).map((x, i) => ((x - at[i]!) * 1000) / c.sec);
    expect(Math.min(...speed)).toBeGreaterThan(0);
    for (let i = 1; i < speed.length; i++) expect(Math.abs(speed[i]! - speed[i - 1]!)).toBeLessThan(flight > 3 ? 0.2 : 0.1); // no jerk
    const near = (moment: number): number => speed[at.findIndex((x) => x >= moment) - 1]!;
    expect(near(0)).toBeLessThan(0.5);
    expect(near(flight)).toBeLessThan(0.55);
    if (flight > 1) expect(near(flight / 2)).toBeGreaterThan(1);
  });
});

describe('which points are shown once more', () => {
  /** Points one after the other; whether each had a replay. */
  const point = (r: Replays, { hits = 3, smash = false, lands = true, won = true, final = false, people = true } = {}): boolean => {
    r.begin();
    for (let i = 1; i <= hits; i++) r.hit(i % 2 ? 0 : 2, i, v3(0, 2, 4), smash && i === hits);
    if (lands) r.landed(hits + 0.5, v3(1, 0, -4));
    r.over(100, { won, final, people });
    return r.view(100) !== null;
  };

  it('a smash, a long rally and the last point, when nobody got the ball', () => {
    expect(point(new Replays(), { smash: true })).toBe(true);
    expect(point(new Replays(), { hits: 10 })).toBe(true);
    expect(point(new Replays(), { hits: 1, final: true })).toBe(true);
    expect(point(new Replays())).toBe(false);
    expect(point(new Replays(), { hits: 9 })).toBe(false);
  });

  it('not when the point was lost by whoever hit last, nor for a ball that was not in, nor with nobody there', () => {
    for (const o of [{ won: false }, { lands: false }, { people: false }]) expect(point(new Replays(), { smash: true, final: true, hits: 12, ...o })).toBe(false);
  });

  it('three points lie between two of them, but not before the last one', () => {
    const r = new Replays();
    expect([1, 2, 3, 4, 5, 6].map(() => point(r, { smash: true }))).toEqual([true, false, false, false, true, false]);
    expect(point(r, { final: true })).toBe(true);
  });

  it('shows the first landing, and ends when somebody has seen enough', () => {
    const r = new Replays();
    r.begin();
    r.hit(0, 5, v3(0, 2, 4), true);
    r.landed(5.4, v3(1, 0, -4));
    r.landed(6, v3(1, 0, -9));
    r.over(10, { won: true, final: false, people: true });
    expect(r.view(9.9)).toBeNull();
    expect(r.view(10)).toMatchObject({ clock: 4.5, hit: { slot: 0, clock: 5 }, down: { clock: 5.4, pos: { z: -4 } } });
    expect(r.sec).toBeGreaterThan(2);
    expect(r.skip(9.9)).toBe(false); // from the point itself
    expect(r.skip(10.2)).toBe(true);
    expect(r.view(10.3)).not.toBeNull();
    expect(r.skip(10.3)).toBe(true);
    expect(r.view(10.3)).toBeNull();
    expect(r.sec).toBe(0);
    expect(r.shown).toBe(true);
  });
});
