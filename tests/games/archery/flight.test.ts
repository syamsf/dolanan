import { describe, expect, it } from 'vitest';
import { EYE, ground, landing, placeAt, wayAt } from '../../../src/games/archery/flight.ts';
import { centreAt, course, pointsAt, shoot, type Target } from '../../../src/games/archery/course.ts';

/** Straight ahead at the height of the eye. */
const ahead = (dist: number): Target => ({ dist, yaw: 0, y: EYE, sway: 0, winds: [0, 0, 0] });
const level = { yaw: 0, pitch: 0 };

describe('an arrow', () => {
  it.each([[15, 0, 0.034], [25, -0.151, 0.096], [30, -0.271, 0.138], [40, -0.602, 0.245]])('at %i m drops and drifts as the design says', (dist, drop, drift) => {
    const calm = shoot({ aim: level, pull: 1, wind: 0 }, ahead(dist), 0)!;
    expect(calm.dy).toBeCloseTo(drop, 2);
    expect(calm.dx).toBeCloseTo(0, 6);
    expect(shoot({ aim: level, pull: 1, wind: 3 }, ahead(dist), 0)!.dx).toBeCloseTo(drift, 2);
    expect(shoot({ aim: level, pull: 1, wind: -3 }, ahead(dist), 0)!.dx).toBeCloseTo(-drift, 2);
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
  const RANGES = [[0, 0], [0, 2], [1, 3], [2, 5]] as const;

  it('is the same for the same seed, and a shorter game is the start of a longer one', () => {
    expect(course(7, 4)).toEqual(course(7, 4));
    expect(course(7, 2)).toEqual(course(7, 4).slice(0, 2));
    expect(course(7, 4)).not.toEqual(course(8, 4));
  });

  it('stays inside what the design allows', () => {
    const blows = new Set<number>();
    for (let seed = 0; seed < 200; seed++) {
      const all = course(seed, 4);
      expect(all.map((t) => t.dist)).toEqual([15, 25, 30, 40]);
      expect(all.map((t) => t.sway)).toEqual([0, 0, 1.2, 0]);
      all.forEach((t, i) => {
        expect(Math.abs(t.yaw)).toBeGreaterThanOrEqual(3);
        expect(Math.abs(t.yaw)).toBeLessThanOrEqual(9);
        expect(t.y).toBeGreaterThanOrEqual(1.5);
        expect(t.y).toBeLessThanOrEqual(2.6);
        expect(t.winds).toHaveLength(3);
        for (const w of t.winds) {
          expect(Math.abs(w)).toBeGreaterThanOrEqual(RANGES[i]![0]);
          expect(Math.abs(w)).toBeLessThanOrEqual(RANGES[i]![1]);
          if (i > 0) blows.add(Math.sign(w));
        }
      });
    }
    expect([...blows].filter((s) => s !== 0).sort()).toEqual([-1, 1]);
  });

  it('has a third target that goes 1.2 m to either side in 12 s, and must be led by 27 cm', () => {
    const t = { ...ahead(30), sway: 1.2 };
    expect(centreAt(t, 0).x).toBeCloseTo(0);
    expect(centreAt(t, 3).x).toBeCloseTo(1.2);
    expect(centreAt(t, 9).x).toBeCloseTo(-1.2);
    expect(centreAt(t, 12).x).toBeCloseTo(0);
    expect(shoot({ aim: level, pull: 1, wind: 0 }, t, 0)!.dx).toBeCloseTo(-0.27, 2);
  });

  it('tells where an arrow is as the archer sees it, also on a target to the side', () => {
    const t: Target = { ...ahead(25), yaw: 9 };
    const right = shoot({ aim: { yaw: 9.5, pitch: 0.4 }, pull: 1, wind: 0 }, t, 0)!;
    expect(right.dx).toBeGreaterThan(0.2);
    expect(right.dx).toBeLessThan(0.24);
  });
});
