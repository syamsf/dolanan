import { describe, expect, it } from 'vitest';
import { rightAim } from '../../../src/games/archery/ai.ts';
import { balloonAt, BEAM, centreAt, course, HEDGE, pointsAt, rightOf, crossing, type Kind, type Target } from '../../../src/games/archery/course.ts';
import { reach, type Aim } from '../../../src/games/archery/flight.ts';
import { intoHedge, movedOn, outcome, type Moment } from '../../../src/games/archery/outcome.ts';
import { airOf, windAt } from '../../../src/games/archery/wind.ts';

const SEEDS = Array.from({ length: 300 }, (_, i) => i);
/** The first target of that kind, with its wind. */
function find(kind: Kind): { t: Target; at: (clock: number, since?: number) => Moment } {
  for (const seed of SEEDS) {
    const all = course(seed, 4);
    const i = all.findIndex((t) => t.kind === kind && t.dist > 15);
    if (i >= 0) return { t: all[i]!, at: (clock, since = 1) => ({ clock, since, air: airOf(seed, all)[i]! }) };
  }
  throw new Error(kind);
}
/** The aim over the hedge that comes down in the middle, or as near to it as a full pull gets without going into the hedge. */
function overHedge(t: Target, pull: number): number {
  let best = 0;
  const { yaw } = rightAim(t, 0, 0, pull);
  for (let pitch = -5; pitch < 45; pitch += 0.02) {
    const a = { aim: { yaw, pitch }, pull, wind: 0 };
    if (intoHedge(a, t) !== null) continue;
    const at = crossing(a, t, 0);
    if (at) best = Math.max(best, pointsAt(Math.hypot(at.dx, at.dy)));
  }
  return best;
}

describe('what stands there', () => {
  it('is another thing in other matches, each of them often enough', () => {
    const seen = [15, 25, 30, 40].map((dist, i) => SEEDS.map((s) => course(s, 4)[i]!).map((t) => { expect(t.dist).toBe(dist); return t.kind; }));
    expect(seen.map((k) => [...new Set(k)].sort())).toEqual([['still'], ['balloons', 'still'], ['hedge', 'slide', 'swing'], ['still']]);
    for (const [i, kinds] of [[1, ['balloons', 'still']], [2, ['hedge', 'slide', 'swing']]] as const) {
      for (const k of kinds) expect(seen[i]!.filter((x) => x === k).length).toBeGreaterThan((SEEDS.length / kinds.length) * 0.7);
    }
  });

  it('swings as on ropes: 1.2 m to either side in 6 s, always as far from the beam', () => {
    const { t } = find('swing');
    const [mid, r] = [centreAt(t, 0), rightOf(t)];
    const sides = Array.from({ length: 121 }, (_, i) => {
      const c = centreAt(t, i / 20);
      const aside = (c.x - mid.x) * r.x + (c.z - mid.z) * r.z;
      expect(Math.hypot(aside, BEAM - c.y)).toBeCloseTo(BEAM - t.y, 9);
      return aside;
    });
    expect(Math.max(...sides)).toBeCloseTo(1.2, 3);
    expect(Math.min(...sides)).toBeCloseTo(-1.2, 3);
    expect(sides.at(-1)).toBeCloseTo(0, 6);
  });
});

describe('the balloons', () => {
  it('are five that never touch each other or the grass, for 5, 5, 8, 8 and 10 points, the smaller the more', () => {
    for (const seed of SEEDS) {
      const t = course(seed, 2)[1]!;
      if (!t.balloons) continue;
      expect(t.balloons.map((b) => b.points).sort((a, b) => a - b)).toEqual([5, 5, 8, 8, 10]);
      for (const wind of [-3, 0, 3]) for (let clock = 0; clock < 9; clock += 0.7) {
        const at = t.balloons.map((_, i) => balloonAt(t, i, clock, wind));
        at.forEach((p, i) => {
          const { r } = t.balloons![i]!;
          expect(p.y - r).toBeGreaterThan(0.8);
          for (let j = 0; j < i; j++) expect(Math.hypot(p.x - at[j]!.x, p.y - at[j]!.y, p.z - at[j]!.z)).toBeGreaterThan(r + t.balloons![j]!.r + 0.05);
        });
      }
    }
  });

  it('are popped once, by the arrow that goes through one', () => {
    const { t, at } = find('balloons');
    const m = at(4);
    const wind = 0;
    for (const i of [0, 1, 2, 3, 4]) {
      const aim = rightAim(t, wind, m.clock, 1, (sec) => balloonAt(t, i, m.clock + sec, m.air.side * m.air.calm));
      const a = { aim, pull: 1, wind };
      expect(outcome(a, t, m, [], null)).toMatchObject({ what: 'balloon', balloon: i, points: t.balloons![i]!.points });
      const gone = outcome(a, t, m, [i], null);
      expect(gone).toMatchObject({ what: 'ground', points: 0, balloon: null });
      expect(Math.hypot(gone.dx!, gone.dy!)).toBeGreaterThan(0.1); // to the nearest that is left
    }
    expect(outcome({ aim: { yaw: t.yaw, pitch: 0.5 }, pull: 1, wind }, t, m, [0, 1, 2, 3, 4], null)).toMatchObject({ what: 'ground', dx: null });
  });
});

describe('the hedge', () => {
  const { t, at } = find('hedge');
  const low = (over: Partial<Aim> = {}, pull = 1) => ({ aim: { yaw: t.yaw, pitch: 0, ...over }, pull, wind: 0 });

  it('can be shot over for a ten with half a pull, but for 3 at most with a full one', () => {
    for (const pull of [0.35, 0.45, 0.5]) expect(overHedge(t, pull), `pull ${pull}`).toBe(10);
    expect(overHedge(t, 1)).toBeLessThanOrEqual(3);
  });

  it('stops an arrow in front, or from above, but not one just over it or beside it', () => {
    const o = outcome(low(), t, at(0), [], null);
    expect(o).toMatchObject({ what: 'hedge', points: 0, dx: null });
    expect(Math.hypot(o.pos.x, o.pos.z)).toBeGreaterThan(HEDGE.at - HEDGE.deep / 2);
    expect(Math.hypot(o.pos.x, o.pos.z)).toBeLessThan(HEDGE.at + HEDGE.deep / 2);

    // Slowly up, until it is over: on the way there are some that come down on the top.
    let above = 0;
    const height = (a: ReturnType<typeof low>, far: number): number => reach(a, t.yaw, far)?.pos.y ?? 0;
    for (let pitch = 0; pitch < 30; pitch += 0.01) {
      const a = low({ pitch }, 0.2);
      const [front, back] = [height(a, HEDGE.at - HEDGE.deep / 2), height(a, HEDGE.at + HEDGE.deep / 2)];
      expect(intoHedge(a, t) !== null, `${pitch}`).toBe(front < HEDGE.high || back < HEDGE.high);
      if (front < HEDGE.high || back >= HEDGE.high) continue;
      above++;
      expect(outcome(a, t, at(0), [], null).pos.y).toBeGreaterThan(1.6);
    }
    expect(above).toBeGreaterThan(0);
    expect(outcome(low({ yaw: t.yaw + 21 }), t, at(0), [], null).what).toBe('ground');
    expect(outcome(low({ yaw: t.yaw + 17 }), t, at(0), [], null).what).toBe('hedge');
    expect(outcome(low({ pitch: -30 }), t, at(0), [], null).what).toBe('ground'); // into the grass before it
  });

  it('is not there at any other target', () => {
    for (const kind of ['still', 'slide', 'swing', 'balloons'] as const) expect(intoHedge({ aim: { yaw: 0, pitch: 0 }, pull: 1, wind: 0 }, find(kind).t)).toBeNull();
  });
});

it('moves an arrow only as far as what it hits has gone on, and only when it was seen late', () => {
  const { t, at } = find('swing');
  const m = at(1);
  const hit = outcome({ aim: rightAim(t, 0, 1), pull: 1, wind: 0 }, t, m, [], null);
  expect(hit).toMatchObject({ what: 'target', points: 10 });
  expect(movedOn(hit, t, m, 0)).toEqual({ x: 0, y: 0, z: 0 });
  const by = movedOn(hit, t, m, 0.5);
  const [now, then] = [centreAt(t, 1 + hit.t), centreAt(t, 0.5 + hit.t)];
  expect(by.x).toBeCloseTo(now.x - then.x, 9);
  const past = outcome({ aim: { yaw: 40, pitch: 0 }, pull: 1, wind: 0 }, t, m, [], null);
  expect(movedOn(past, t, m, 0.5)).toEqual({ x: 0, y: 0, z: 0 });
});

it('moves an arrow that was seen late with the balloon that it pops, in the wind of both moments', () => {
  const { t, at } = find('balloons');
  const m = at(3, 3.4);
  const wind = (since: number): number => windAt(m.air, since);
  const aim = rightAim(t, wind(3.4), 3, 1, (sec) => balloonAt(t, 2, 3 + sec, wind(3.4 + sec)));
  const hit = outcome({ aim, pull: 1, wind: wind(3.4) }, t, m, [], null);
  expect(hit.balloon).toBe(2);
  const by = movedOn(hit, t, m, 0.6);
  const [now, then] = [balloonAt(t, 2, 3 + hit.t, wind(3.4 + hit.t)), balloonAt(t, 2, 2.4 + hit.t, wind(2.8 + hit.t))];
  expect(Math.hypot(by.x, by.y)).toBeGreaterThan(0.02);
  for (const k of ['x', 'y', 'z'] as const) expect(by[k]).toBeCloseTo(now[k] - then[k], 9);
});
