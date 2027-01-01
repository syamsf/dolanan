import { describe, expect, it } from 'vitest';
import { createRng } from '../../../src/core/rng.ts';
import { bat, flightOf, MEET, on, pathFrom, pathOf, playOut, pointsFor, theirPitch, walk, type Bases, type Launch } from '../../../src/games/batting/ball.ts';
import { B, BASES, KINDS, LEVELS } from '../../../src/games/batting/rules.ts';

const none: Bases = [false, false, false];
const ball = (v: number, up: number, turn = 0): Launch => ({ v, up, turn, q: 1 });
const half = (): number => 0.5;

describe('a swing', () => {
  it('meets a good pitch when it is in time: early to the left, late to the right, and hard goes far', () => {
    const hit = (off: number, power = 0.7, loft = 0): Launch => { const r = bat('fast', off, power, loft, half); if (r.is !== 'ball') throw new Error(r.is); return r.l; };
    expect(hit(0).q).toBe(1);
    expect(hit(-0.09).turn).toBeLessThan(-0.3);
    expect(hit(0.09).turn).toBeGreaterThan(0.3);
    expect(hit(0, 1).v).toBeGreaterThan(hit(0, 0.2).v + 8);
    expect([hit(0, 0.7, 1).up, hit(0, 0.7, 0).up, hit(0, 0.7, -1).up].map((x) => Math.round(x * 100))).toEqual([56, 28, 2]);
  });
  it('misses when it is not, and a bad pitch nearly always', () => {
    expect(bat('fast', 0.25, 1, 0, half)).toEqual({ is: 'miss' });
    expect(bat('bad', 0.05, 1, 0, half)).toEqual({ is: 'miss' });
    expect(bat('bad', null, 0, 0, half)).toEqual({ is: 'take' });
    expect(bat('curve', null, 0, 0, half)).toEqual({ is: 'look' });
  });
});

describe('the ball', () => {
  it('goes over the fence when it is hit hard and high, and is beside the lines when it goes too far to a side', () => {
    expect(pathFrom(MEET, ball(25.8, 0.56))).toMatchObject({ home: true, foul: false });
    expect(pathFrom(MEET, ball(15, 0.3))).toMatchObject({ home: false, foul: false });
    for (const turn of [-1, 1]) expect(pathFrom(MEET, ball(18, 0.4, turn)).foul).toBe(true);
  });
  it('comes back off the fence, and never goes through it', () => {
    const p = pathFrom(MEET, ball(25.5, 0.3));
    expect(p.wall).not.toBe(null);
    for (const q of p.at) expect(Math.hypot(q.x, q.z)).toBeLessThan(B.fence + 0.01);
  });
  it('is worth more the further it comes', () => {
    expect([pointsFor(pathFrom(MEET, ball(11, 0.3))), pointsFor(pathFrom(MEET, ball(25.8, 0.56))), pointsFor(pathFrom(MEET, ball(20, 0.4, 1.2)))]).toEqual([0, 5, 0]);
    const far = [16, 19, 22].map((v) => pointsFor(pathFrom(MEET, ball(v, 0.5))));
    expect(far).toEqual([...far].sort());
    expect(far.at(-1)).toBeGreaterThan(far[0]!);
  });
  it('is worked out the same at another screen, out of what is sent there', () => {
    const l: Launch = { v: 19.123456789, up: 0.4321, turn: -0.234567, q: 0.77 };
    const a = playOut(pathFrom(MEET, l), [true, false, true], 1);
    expect(playOut(pathFrom(MEET, JSON.parse(JSON.stringify(l)) as Launch), [true, false, true], 1)).toEqual(a);
  });
});

describe('the field', () => {
  it('gets to every ball that is not over the fence, some of them in the air', () => {
    const rng = createRng(5);
    let caught = 0;
    for (let i = 0; i < 300; i++) {
      const r = bat('fast', (rng() - 0.5) * 0.2, rng(), rng() < 0.4 ? 1 : rng() < 0.7 ? 0 : -1, rng);
      if (r.is !== 'ball') continue;
      const p = playOut(pathFrom(MEET, r.l), none, 0);
      if (p.path.foul || p.path.home) continue;
      expect(p.by, JSON.stringify(r.l)).not.toBe(null);
      expect(p.seconds).toBeLessThan(15);
      expect(p.outs === 1).toBe(p.caught || p.bases === 0);
      if (p.caught) caught++; else expect(Math.hypot(on(p.path, p.t).x - p.spot.x, on(p.path, p.t).z - p.spot.z)).toBeLessThan(1e-9);
    }
    expect(caught).toBeGreaterThan(20);
    expect(caught).toBeLessThan(200);
  });
  it('sends everybody on as far as the batter gets, and home', () => {
    const p = playOut(pathFrom(MEET, ball(25.8, 0.56)), [true, false, true], 0);
    expect(p).toMatchObject({ runs: 3, bases: 4, on: [false, false, false] });
    const out = playOut(pathFrom(MEET, ball(11, 0)), [false, false, true], 2);
    if (out.outs) expect(out.runs).toBe(0); // the third out: nobody comes home on it
  });
});

it('a walk sends on only those who have to go', () => {
  expect(walk(none)).toEqual({ on: [true, false, false], runs: 0 });
  expect(walk([false, true, false])).toEqual({ on: [true, true, false], runs: 0 });
  expect(walk([true, false, true])).toEqual({ on: [true, true, true], runs: 0 });
  expect(walk([true, true, true])).toEqual({ on: [true, true, true], runs: 1 });
});

it('each pitch comes from the hand to where it should, the bad one wide; and sooner when it was thrown well', () => {
  const from = { x: 0.2, y: 1.8, z: 0.8 - B.mound };
  for (const k of KINDS) {
    expect(pathOf(k, from, 0)).toEqual(from);
    const end = pathOf(k, from, 1);
    expect(Math.hypot(end.x - MEET.x, end.y - MEET.y) > 0.5, k).toBe(k === 'bad');
    expect(flightOf(k, 1)).toBeLessThan(flightOf(k, 0.25));
  }
  expect(BASES).toHaveLength(5);
});
it('a computer that has thrown two bad ones is more careful', () => {
  const bad = (careful: boolean): number => { const rng = createRng(3); return Array.from({ length: 600 }, () => theirPitch(LEVELS.normal, careful, rng)).filter((k) => k === 'bad').length; };
  expect(bad(true)).toBeLessThan(bad(false) * 0.6);
});
