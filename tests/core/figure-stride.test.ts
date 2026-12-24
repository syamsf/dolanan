import { describe, expect, it } from 'vitest';
import { Stride, type StrideInput } from '../../src/core/render/figure/stride.ts';
import { v3, type Vec3 } from '../../src/core/vec.ts';

const flat = (a: Vec3, b: Vec3): number => Math.hypot(a.x - b.x, a.z - b.z);
/** Feet belong 0.2 m either side of the player. */
const order = (at: Vec3, goal: Vec3, over: Partial<StrideInput> = {}): StrideInput =>
  ({ at, goal, arriveIn: null, home: (foot, root) => v3(root.x + (foot === 0 ? 0.2 : -0.2), 0, root.z), yaw: 0, jump: 0, ...over });

/** A player standing at the origin sets off for `goal`, to be there in `arriveIn` s; `each` sees every frame. */
function go(goal: Vec3, arriveIn: number | null, sec: number, fps = 60, each: (s: Stride) => void = () => {}): Stride {
  const s = new Stride();
  s.update(order(v3(0, 0, 0), v3(0, 0, 0)), 0);
  for (let i = 0; i < Math.round(sec * fps); i++) {
    s.update(order(v3(0, 0, 0), goal, { arriveIn: arriveIn === null ? null : arriveIn - i / fps }), 1 / fps);
    each(s);
  }
  return s;
}

describe('Stride', () => {
  it('is there in time, and has stopped', () => {
    const s = go(v3(2.4, 0, -1.8), 0.8, 0.8);
    expect(flat(s.root, v3(2.4, 0, -1.8))).toBeLessThan(0.05);
    expect(Math.hypot(s.velocity.x, s.velocity.z)).toBeLessThan(0.8);
  });

  it('gets there unhurried when nothing is coming', () => {
    const s = go(v3(3, 0, 0), null, 1.6);
    expect(flat(s.root, v3(3, 0, 0))).toBeLessThan(0.05);
  });

  it('speeds up and brakes: never at once', () => {
    let last = v3(0, 0, 0);
    let top = 0;
    go(v3(3.2, 0, 0), 0.5, 1.2, 60, (s) => {
      expect(Math.hypot(s.velocity.x - last.x, s.velocity.z - last.z)).toBeLessThanOrEqual(42 / 60 + 1e-6);
      last = { ...s.velocity };
      top = Math.max(top, Math.hypot(last.x, last.z));
    });
    expect(top).toBeGreaterThan(5);
    expect(top).toBeLessThanOrEqual(7.2 + 1e-6);
  });

  it('a planted foot stays exactly where it landed, and the feet take turns', () => {
    const steps = [0, 0];
    let was: { at: Vec3; planted: boolean }[] | null = null;
    let airborne = 0;
    go(v3(3.2, 0, 1), 0.9, 1.6, 60, (s) => {
      s.feet.forEach((f, i) => {
        const b = was?.[i];
        if (b?.planted && f.planted) expect(f.at).toEqual(b.at);
        if (b && !b.planted && f.planted) steps[i]!++;
        expect(f.lift).toBeGreaterThanOrEqual(0);
        if (f.planted) expect(f.lift).toBe(0);
      });
      if (!s.feet[0].planted && !s.feet[1].planted) airborne++;
      was = s.feet.map((f) => ({ at: { ...f.at }, planted: f.planted }));
    });
    expect(steps[0]).toBeGreaterThanOrEqual(2);
    expect(steps[1]).toBeGreaterThanOrEqual(2);
    expect(airborne).toBeLessThan(40); // it runs, it does not fly
  });

  it('stands on both feet, near where they belong, soon after stopping', () => {
    const s = go(v3(3, 0, 0), 0.8, 1.2);
    expect(s.feet.map((f) => f.planted)).toEqual([true, true]);
    expect(flat(s.feet[0].at, v3(3.2, 0, 0))).toBeLessThan(0.15);
    expect(flat(s.feet[1].at, v3(2.8, 0, 0))).toBeLessThan(0.15);
  });

  it('is much the same at any frame rate', () => {
    const [slow, fast] = [go(v3(3, 0, 0), 0.8, 0.5, 30), go(v3(3, 0, 0), 0.8, 0.5, 120)];
    expect(flat(slow.root, fast.root)).toBeLessThan(0.1);
  });

  it('a new place far away is not a run', () => {
    const s = go(v3(1, 0, 0), 0.5, 0.2);
    s.update(order(v3(0, 0, 9), v3(0, 0, 9)), 1 / 60);
    expect(s.root).toEqual(v3(0, 0, 9));
    expect(s.velocity).toEqual(v3(0, 0, 0));
    expect(s.feet.map((f) => f.planted)).toEqual([true, true]);
    expect(flat(s.feet[0].at, s.root)).toBeCloseTo(0.2, 6);
  });

  it('left behind by the match, it runs after it and is never put there', () => {
    const s = go(v3(3, 0, 0), 0.6, 0.6);
    const home = v3(-3, 0, 0);
    for (let i = 1; i <= 150; i++) { // the match's player, on the way there only just, is back at once
      const from = { ...s.root };
      s.update(order(v3(Math.max(-3, -i * 0.15), 0, 0), home), 1 / 60);
      expect(flat(from, s.root)).toBeLessThan(0.13);
      if (i === 100) expect(flat(s.root, home)).toBeLessThan(0.6);
    }
    expect(flat(s.root, home)).toBeLessThan(0.05);
  });

  it('forgets everything on reset', () => {
    const s = go(v3(3, 0, 0), 0.5, 0.25);
    s.reset();
    s.update(order(v3(1, 0, 1), v3(1, 0, 1)), 1 / 60);
    expect(s.root).toEqual(v3(1, 0, 1));
    expect(s.velocity).toEqual(v3(0, 0, 0));
  });

  it('one long frame does not throw the player off', () => {
    const s = go(v3(2, 0, 0), 0.5, 0.2);
    s.update(order(v3(0, 0, 0), v3(2, 0, 0)), 2);
    expect(s.root.x).toBeGreaterThan(0);
    expect(s.root.x).toBeLessThan(2.3);
  });

  it('both feet leave the floor in a jump, and land under the player', () => {
    const s = go(v3(0, 0, 0), null, 0.2);
    for (let i = 0; i < 12; i++) s.update(order(v3(0, 0, 0), v3(0, 0, 0), { jump: 0.3 }), 1 / 60);
    expect(s.feet.every((f) => !f.planted && f.lift >= 0.3)).toBe(true);
    for (let i = 0; i < 24; i++) s.update(order(v3(0, 0, 0), v3(0, 0, 0)), 1 / 60);
    expect(s.feet.map((f) => f.planted)).toEqual([true, true]);
  });
});
