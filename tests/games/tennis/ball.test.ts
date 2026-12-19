import { describe, expect, it } from 'vitest';
import { isBallDead, simulate, type Ball } from '../../../src/games/tennis/ball.ts';
import { createRng, gaussian } from '../../../src/core/rng.ts';
import { v3 } from '../../../src/core/vec.ts';

const mk = (pos: [number, number, number], vel: [number, number, number], spin = 0): Ball => ({
  pos: v3(...pos),
  vel: v3(...vel),
  spin,
});

describe('ball', () => {
  it('dropped ball bounces lower each time', () => {
    const b = mk([0, 2, 0], [0, 0, 0]);
    let apex = 0;
    const apexes: number[] = [];
    let bounces = 0;
    simulate(b, 3, (s, _t, ev) => {
      apex = Math.max(apex, s.pos.y);
      if (ev.some((e) => e.type === 'bounce')) {
        bounces++;
        apexes.push(apex);
        apex = 0;
      }
    });
    expect(bounces).toBeGreaterThanOrEqual(3);
    expect(apexes[1]).toBeLessThan(apexes[0]);
    expect(apexes[2]).toBeLessThan(apexes[1]);
  });

  it('does not mutate the input ball', () => {
    const b = mk([0, 2, 0], [1, 0, 0]);
    simulate(b, 1);
    expect(b.pos).toEqual(v3(0, 2, 0));
    expect(b.vel).toEqual(v3(1, 0, 0));
  });

  it('topspin dips: lands shorter than flat with same launch', () => {
    const firstBounceZ = (spin: number) => {
      let z = NaN;
      simulate(mk([0, 1, 10], [0, 4, -25], spin), 3, (s, _t, ev) => {
        if (ev.some((e) => e.type === 'bounce')) {
          z = s.pos.z;
          return true;
        }
      });
      return z;
    };
    const flat = firstBounceZ(0);
    const top = firstBounceZ(1);
    expect(top).toBeGreaterThan(flat); // closer to the net (z=0) = shorter
  });

  it('low ball into net emits net and stays on hitter side', () => {
    let net = false;
    const zs: number[] = [];
    simulate(mk([0, 0.5, 5], [0, 0.5, -20]), 2, (s, _t, ev) => {
      if (ev.some((e) => e.type === 'net')) net = true;
      if (net) zs.push(s.pos.z);
    });
    expect(net).toBe(true);
    expect(zs.length).toBeGreaterThan(0);
    expect(zs.every((z) => z > 0)).toBe(true);
  });

  it('rolling ball becomes dead within 10 s', () => {
    let deadAt = Infinity;
    simulate(mk([0, 0.033, 0], [0, 0, -3]), 10, (s, t) => {
      if (isBallDead(s)) {
        deadAt = t;
        return true;
      }
    });
    expect(deadAt).toBeLessThan(10);
  });

  it('ball resting on net-cord becomes dead', () => {
    let dead = false;
    simulate(mk([0, 0.95, 0], [0, 0, 0]), 3, (s) => {
      if (isBallDead(s)) {
        dead = true;
        return true;
      }
    });
    expect(dead).toBe(true);
  });
});

describe('rng', () => {
  it('is deterministic and in [0,1)', () => {
    const a = createRng(7);
    const b = createRng(7);
    for (let i = 0; i < 100; i++) {
      const x = a();
      expect(x).toBe(b());
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(1);
    }
  });

  it('gaussian has roughly zero mean and unit variance', () => {
    const r = createRng(1);
    const n = 5000;
    const xs = Array.from({ length: n }, () => gaussian(r));
    const mean = xs.reduce((s, x) => s + x, 0) / n;
    const vr = xs.reduce((s, x) => s + (x - mean) ** 2, 0) / n;
    expect(Math.abs(mean)).toBeLessThan(0.1);
    expect(Math.abs(vr - 1)).toBeLessThan(0.1);
  });
});
