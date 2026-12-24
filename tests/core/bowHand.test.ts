import { describe, expect, it } from 'vitest';
import { BowHand } from '../../src/core/bowHand.ts';

type Q = [number, number, number, number];
const mul = ([w, x, y, z]: Q, [a, b, c, d]: Q): Q => [w * a - x * b - y * c - z * d, w * b + x * a + y * d - z * c, w * c - x * d + y * a + z * b, w * d + x * c - y * b + z * a];
const about = (x: number, y: number, z: number, deg: number): Q => {
  const h = (deg * Math.PI) / 360;
  return [Math.cos(h), x * Math.sin(h), y * Math.sin(h), z * Math.sin(h)];
};
type Hold = 'flat' | 'upright';
/** A phone that points `heading` degrees to the right of north and `up` degrees up, rolled a little in the hand. */
const held = (hold: Hold, heading: number, up: number, roll = 0): Q => {
  const way = mul(about(0, 0, 1, -heading), about(1, 0, 0, up + (hold === 'upright' ? 90 : 0)));
  return mul(way, hold === 'upright' ? about(0, 0, 1, roll) : about(0, 1, 0, roll));
};
const STEP = 14;
/** Holds it like that for `ms`, from `t`; what it says at the end, and when that was. */
function hold(h: BowHand, t: number, ms: number, q: Q, pull = 1): { t: number; aim: { yaw: number; pitch: number } } {
  let aim = { yaw: NaN, pitch: NaN };
  let at = t;
  for (; at < t + ms; at += STEP) {
    const i = h.draw({ type: 'draw', t: at, pull, q });
    if (i?.kind === 'draw') aim = { yaw: i.yaw, pitch: i.pitch };
  }
  return { t: at, aim };
}

describe.each(['flat', 'upright'] as const)('a phone held %s', (how) => {
  it('aims as far as the hand turns, from the middle at each pull', () => {
    const h = new BowHand();
    let r = hold(h, 0, 200, held(how, 100, -10));
    expect(r.aim).toEqual({ yaw: expect.closeTo(0, 6), pitch: expect.closeTo(0, 6) });
    r = hold(h, r.t, 1500, held(how, 106, -7));
    expect(r.aim).toEqual({ yaw: expect.closeTo(6, 1), pitch: expect.closeTo(3, 1) });
    const shot = h.loose({ type: 'loose', t: r.t, pull: 0.9 });
    expect(shot).toEqual({ kind: 'loose', pull: 0.9, yaw: expect.closeTo(6, 1), pitch: expect.closeTo(3, 1) });
    expect(h.last).toMatchObject({ hold: how });
    r = hold(h, r.t + 50, 100, held(how, 150, 20));
    expect(r.aim.yaw).toBeCloseTo(0, 6);
  });

  it('does not mind being rolled in the hand', () => {
    const h = new BowHand();
    const r = hold(h, 0, 100, held(how, 20, 5));
    expect(hold(h, r.t, 1000, held(how, 20, 5, 25)).aim).toEqual({ yaw: expect.closeTo(0, 4), pitch: expect.closeTo(0, 4) });
  });

  it('turns past the back of the compass without a jump', () => {
    const h = new BowHand();
    let r = hold(h, 0, 100, held(how, 178, 0));
    for (let a = 178; a <= 188; a += 0.5) r = hold(h, r.t, 30, held(how, a, 0));
    expect(hold(h, r.t, 1200, held(how, 188, 0)).aim.yaw).toBeCloseTo(10, 1);
  });
});

describe('the aim', () => {
  it('is calmer than the hand', () => {
    const h = new BowHand();
    let seed = 1;
    const noise = (): number => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 0.5;
    const raw: number[] = [];
    const calm: number[] = [];
    h.draw({ type: 'draw', t: 0, pull: 1, q: held('upright', 0, 0) });
    for (let i = 1; i < 200; i++) {
      const at = noise();
      const r = h.draw({ type: 'draw', t: i * STEP, pull: 1, q: held('upright', at, 0) });
      if (i > 50 && r?.kind === 'draw') { raw.push(at); calm.push(r.yaw); }
    }
    const spread = (l: number[]): number => Math.sqrt(l.reduce((a, v) => a + v * v, 0) / l.length);
    expect(spread(calm)).toBeLessThan(0.45 * spread(raw));
  });

  it('is the one from just before the finger lifts, which shakes the phone', () => {
    const h = new BowHand();
    const r = hold(h, 0, 1000, held('upright', 0, 0));
    const end = hold(h, r.t, 70, held('upright', 5, -5));
    expect(h.loose({ type: 'loose', t: end.t, pull: 1 })).toEqual({ kind: 'loose', pull: 1, yaw: expect.closeTo(0, 2), pitch: expect.closeTo(0, 2) });
    expect(h.last!.jerk).toBeGreaterThan(1);
  });
});

describe('what arrives late or not at all', () => {
  const q = held('upright', 10, 0);

  it('a reading from before the shot does not begin another pull', () => {
    const h = new BowHand();
    const r = hold(h, 0, 500, q);
    h.loose({ type: 'loose', t: r.t, pull: 1 });
    expect(h.draw({ type: 'draw', t: r.t - 3, pull: 1, q })).toBeNull();
    expect(h.draw({ type: 'draw', t: r.t + 40, pull: 0, q })).toMatchObject({ kind: 'draw', yaw: 0 });
  });

  it('after a break the next pull starts in the middle', () => {
    const h = new BowHand();
    const r = hold(h, 0, 500, q);
    expect(h.draw({ type: 'draw', t: r.t + 2000, pull: 0.1, q: held('upright', 60, 0) })).toMatchObject({ yaw: 0, pitch: 0 });
  });

  it('without any pull there is no shot', () => {
    expect(new BowHand().loose({ type: 'loose', t: 5, pull: 1 })).toBeNull();
  });
});
