import { describe, expect, it } from 'vitest';
import { EYE, ground, landing, placeAt, wayAt } from '../../../src/games/archery/flight.ts';
import { centreAt, course, crossing, pointsAt, shoot, type Target } from '../../../src/games/archery/course.ts';

/** Straight ahead at the height of the eye. */
const ahead = (dist: number): Target => ({ kind: 'still', dist, yaw: 0, y: EYE, sway: 0 });
const level = { yaw: 0, pitch: 0 };

describe('an arrow', () => {
  it.each([[15, 0, 0.047], [25, -0.35, 0.131], [30, -0.63, 0.189], [40, -1.4, 0.336]])('at %i m drops and drifts as the design says', (dist, drop, drift) => {
    const at = (wind: number): { dx: number; dy: number } => crossing({ aim: level, pull: 1, wind }, ahead(dist), 0)!;
    const calm = at(0);
    expect(calm.dy).toBeCloseTo(drop, 2);
    expect(calm.dx).toBeCloseTo(0, 6);
    expect(at(3).dx).toBeCloseTo(drift, 2);
    expect(at(-3).dx).toBeCloseTo(-drift, 2);
  });

  it('goes slower and lands lower with half a pull', () => {
    const at = (pull: number): number => shoot({ aim: level, pull, wind: 0 }, ahead(15), 0)!.dy;
    expect(at(0.5)).toBeLessThan(at(1) - 0.05);
    expect(at(0.8)).toBeLessThan(at(1));
  });

  it('starts at the eye, and flies the way it says', () => {
    const a = { aim: { yaw: 5, pitch: 3 }, pull: 1, wind: 2 };
    expect(placeAt(a, 0)).toEqual({ x: 0, y: EYE, z: expect.closeTo(0) });
    const [p, q, w] = [placeAt(a, 0.3), placeAt(a, 0.301), wayAt(a, 0.3005)];
    for (const k of ['x', 'y', 'z'] as const) expect((q[k] - p[k]) / 0.001).toBeCloseTo(w[k], 2);
    expect(q.x).toBeGreaterThan(0);
  });

  it.each([[0, 89], [0, -85], [80, 0], [-170, 10], [0, 0], [3, 12]])('aimed %f to the side and %f up, comes to an end somewhere', (yaw, pitch) => {
    for (const pull of [0.2, 1]) {
      const { t, pos } = landing({ aim: { yaw, pitch }, pull, wind: 5 });
      expect(t).toBeGreaterThan(0);
      expect(t).toBeLessThan(5);
      expect(Number.isFinite(pos.x + pos.y + pos.z)).toBe(true);
      expect(pos.y).toBeGreaterThan(ground(pos.z) - 0.01);
    }
  });

  it('misses when it goes into the ground first, past the target or backwards', () => {
    expect(shoot({ aim: { yaw: 0, pitch: -20 }, pull: 1, wind: 0 }, ahead(15), 0)).toBeNull();
    expect(shoot({ aim: { yaw: 10, pitch: 0 }, pull: 1, wind: 0 }, ahead(15), 0)).toBeNull();
    expect(shoot({ aim: { yaw: 180, pitch: 0 }, pull: 1, wind: 0 }, ahead(15), 0)).toBeNull();
    expect(shoot({ aim: { yaw: 0, pitch: 90 }, pull: 1, wind: 0 }, ahead(15), 0)).toBeNull();
  });
});

describe('the points', () => {
  it.each([[0, 10], [0.08, 10], [0.081, 9], [0.4, 6], [0.72, 2], [0.721, 1], [0.8, 1], [0.801, 0], [9, 0]])('%f m from the middle are %i', (miss, points) => {
    expect(pointsAt(miss)).toBe(points);
  });
});

describe('the course', () => {
  it('is the same for the same seed, and a shorter game is the start of a longer one', () => {
    expect(course(7, 4)).toEqual(course(7, 4));
    expect(course(7, 2)).toEqual(course(7, 4).slice(0, 2));
    expect(course(7, 4)).not.toEqual(course(8, 4));
  });

  it('stays inside what the design allows', () => {
    for (let seed = 0; seed < 200; seed++) {
      const all = course(seed, 4);
      expect(all.map((t) => t.dist)).toEqual([15, 25, 30, 40]);
      all.forEach((t) => {
        expect(Math.abs(t.yaw)).toBeGreaterThanOrEqual(3);
        expect(Math.abs(t.yaw)).toBeLessThanOrEqual(9);
        expect(t.sway).toBe(t.kind === 'slide' || t.kind === 'swing' ? 1.2 : 0);
        expect(t.y).toBeGreaterThanOrEqual(t.kind === 'hedge' ? 1.1 : 1.5);
        expect(t.y).toBeLessThanOrEqual(2.6);
      });
    }
  });

  it('has a sliding target that goes 1.2 m to either side in 12 s, and must be led by 38 cm', () => {
    const t = { ...ahead(30), kind: 'slide' as const, sway: 1.2 };
    expect(centreAt(t, 0).x).toBeCloseTo(0);
    expect(centreAt(t, 3).x).toBeCloseTo(1.2);
    expect(centreAt(t, 9).x).toBeCloseTo(-1.2);
    expect(centreAt(t, 12).x).toBeCloseTo(0);
    expect(shoot({ aim: level, pull: 1, wind: 0 }, t, 0)!.dx).toBeCloseTo(-0.37, 1);
  });

  it('tells where an arrow is as the archer sees it, also on a target to the side', () => {
    const t: Target = { ...ahead(25), yaw: 9 };
    const right = shoot({ aim: { yaw: 9.5, pitch: 0.4 }, pull: 1, wind: 0 }, t, 0)!;
    expect(right.dx).toBeGreaterThan(0.2);
    expect(right.dx).toBeLessThan(0.24);
  });
});
