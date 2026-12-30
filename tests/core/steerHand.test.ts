import { Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { STEER_HAND, SteerHand } from '../../src/core/steerHand.ts';

/** In a world with x to the right, y towards the screen and z up. */
const [RIGHT, AHEAD, UP] = [new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1)];
const deg = (n: number): number => (n * Math.PI) / 180;
const about = (axis: Vector3, by: number): Quaternion => new Quaternion().setFromAxisAngle(axis, deg(by));
/** Ways to hold it: flat with the top to the screen, upright with its back to it, on its edge as after a throw, and pointing up to the front. */
const HELD: Record<string, Quaternion> = {
  flat: new Quaternion(), upright: about(RIGHT, 90), edge: about(AHEAD, 90), slanted: about(RIGHT, 40), turned: about(UP, 70).multiply(about(RIGHT, 20)),
};
const blade = (t: number, q: Quaternion, dps = 0): Parameters<SteerHand['feed']>[0] => ({ t, q: [q.w, q.x, q.y, q.z], step: 10, g: [dps, 0, 0, 0, 0, 0] });
const steer = (held: Quaternion, turn: Quaternion): number => {
  const h = new SteerHand();
  h.begin();
  h.feed(blade(0, held));
  return h.feed(blade(500, turn.clone().multiply(held))).to;
};
/** Where the screen is as this phone is held. */
const aheadOf = (name: string): Vector3 => (name === 'turned' ? AHEAD.clone().applyQuaternion(about(UP, 70)) : AHEAD);

describe('steering by hand', () => {
  for (const [name, held] of Object.entries(HELD)) {
    it(`${name}: leaning and pointing to the right go right, to the left go left`, () => {
      for (const side of [-1, 1]) {
        expect(steer(held, about(aheadOf(name), side * 40))).toBe(side);
        expect(steer(held, about(UP, -side * 40))).toBe(side);
        const some = steer(held, about(aheadOf(name), side * 15)) * side;
        expect(some).toBeGreaterThan(0.2);
        expect(some).toBeLessThan(0.7);
      }
    });
    it(`${name}: lowering or raising the arm, and a small shake, do nothing`, () => {
      const right = aheadOf(name).clone().cross(UP);
      for (const by of [-30, 30]) expect(Math.abs(steer(held, about(right, by)))).toBeLessThan(0.01);
      expect(steer(held, about(aheadOf(name), STEER_HAND.dead - 1))).toBe(0);
    });
  }

  it('begins once the arm has come to rest, or after a while', () => {
    const h = new SteerHand();
    h.begin();
    expect(h.feed(blade(0, HELD.flat!, 500)).to).toBe(0);
    expect(h.feed(blade(200, about(AHEAD, 60), 500)).to).toBe(0);
    expect(h.feed(blade(300, about(AHEAD, 80), 50)).to).toBe(0); // from here on
    expect(h.feed(blade(400, about(AHEAD, 40))).to).toBe(-1);
    h.begin();
    h.feed(blade(1000, HELD.flat!, 500));
    expect(h.feed(blade(1000 + STEER_HAND.settle, about(AHEAD, 60), 500)).to).toBe(0);
    expect(h.feed(blade(1600, HELD.flat!, 500)).to).toBe(-1);
  });

  it('knows a turn whichever way its numbers are signed', () => {
    const h = new SteerHand();
    h.begin();
    h.feed(blade(0, HELD.flat!));
    const q = about(AHEAD, 20);
    const [a, b] = [h.feed(blade(100, q)).to, h.feed(blade(110, new Quaternion(-q.x, -q.y, -q.z, -q.w))).to];
    expect(b).toBeCloseTo(a, 6);
  });
});
