import { describe, expect, it } from 'vitest';
import { BALL, chances, fly, placeAt, throwTo, type Court } from '../../../src/core/rally/ball.ts';
import { shoot, SHOTS, type Shot } from '../../../src/core/rally/shots.ts';
import { v3 } from '../../../src/core/vec.ts';

const OPEN: Court = { x: 3, z: 5.7, net: 0.86, bounce: 0.68, kitchen: 1.9, walls: false };
const CAGE: Court = { x: 3.9, z: 7.2, net: 0.88, bounce: 0.74, kitchen: 0, walls: true };

describe('a ball', () => {
  it('comes down where it is thrown, over the net', () => {
    for (const [z, x] of [[-1.05, 2], [-4.7, -2.4], [-3, 0]] as const) {
      const f = fly(v3(1, 0.8, 5), throwTo(v3(1, 0.8, 5), v3(x, BALL, z), 0.5, 'flat', OPEN.net), OPEN);
      expect(f.met[0]!.is).toBe('floor');
      expect(Math.hypot(f.met[0]!.p.x - x, f.met[0]!.p.z - z)).toBeLessThan(0.15);
      expect(f.pts.find((p) => p.z < 0)!.y).toBeGreaterThan(OPEN.net);
    }
  });

  it('drops at the net when it is too low, on the side it came from', () => {
    const f = fly(v3(0, 0.6, 4), v3(0, 1, -9), OPEN);
    expect(f.met[0]!.is).toBe('net');
    expect(f.pts.at(-1)!.z).toBeGreaterThan(0);
  });

  it('is where the flight says at any time, also before and after it', () => {
    const f = fly(v3(0, 1, 4), v3(0, 3, -6), OPEN);
    expect(placeAt(f, -1)).toEqual(f.pts[0]);
    expect(placeAt(f, 99)).toEqual(f.pts.at(-1));
    expect(placeAt(f, 0.5).z).toBeCloseTo(1, 1);
  });

  it('comes back off the glass, less off the fence, and leaves over the top', () => {
    const met = (y: number, vy: number, vz: number) => fly(v3(0, y, -5), v3(0, vy, vz), CAGE);
    const back = (f: ReturnType<typeof met>, is: string): number => { const m = f.met.find((q) => q.is === is)!; return placeAt(f, m.t + 0.1).z - m.p.z; };
    expect(back(met(1, 2, -8), 'glass')).toBeGreaterThan(0.4);
    expect(back(met(2.4, 4, -8), 'fence')).toBeGreaterThan(0.2);
    expect(back(met(2.4, 4, -8), 'fence')).toBeLessThan(back(met(1, 2, -8), 'glass'));
    expect(met(3, 8, -8).met.some((m) => m.is === 'over')).toBe(true);
  });

  it('comes down inside the court with every shot, from anywhere on the other half', () => {
    for (const c of [OPEN, CAGE]) for (const shot of Object.keys(SHOTS) as Shot[]) for (const x of [-1, 0, 1]) for (const [fx, y, fz] of [[-2, 0.7, 5], [2, 0.6, 2.2], [0, 1.9, 2.6]] as const) {
      if (shot === 'speed' && y < 1) continue; // from there that is a mistake
      const first = shoot(c, v3(fx, y, fz), shot, -1, x, false, 0.5).met[0]!;
      expect(first.is, `${shot} ${x} ${fz}`).toBe('floor');
      expect(Math.abs(first.p.x), shot).toBeLessThanOrEqual(c.x);
      expect(-first.p.z, shot).toBeLessThanOrEqual(c.z);
      expect(-first.p.z, shot).toBeGreaterThan(0);
    }
  });
});

describe('the chances to hit it', () => {
  it('are after the bounce when it has to bounce, or comes down in the kitchen', () => {
    const deep = shoot(OPEN, v3(0, 1, 5), 'deep', -1, 0, false, 0);
    expect(chances(deep, OPEN, -1, 2.3, true).map((c) => c.is)).toEqual(['ground']);
    const dink = shoot(OPEN, v3(0, 0.6, 2.3), 'dink', -1, 0, false, 0);
    expect(chances(dink, OPEN, -1, 2.3, false).map((c) => c.is)).toEqual(['ground']);
  });

  it('are never out of reach behind the court', () => {
    for (const shot of Object.keys(SHOTS) as Shot[]) for (const y of [0.5, 1, 1.9]) for (const z of [2.3, 5.8]) for (const q of chances(shoot(OPEN, v3(1, y, z), shot, -1, 0.5, false, 0.5), OPEN, -1, 2.3, z > 5)) {
      expect(Math.abs(q.p.z), `${shot} ${y} ${z} ${q.is}`).toBeLessThan(OPEN.z + 1.3);
    }
  });

  it('are over the head for a ball that pops up, before the bounce', () => {
    const [first] = chances(shoot(OPEN, v3(0, 0.6, 2.3), 'pop', -1, 0, false, 0), OPEN, -1, 2.3, false);
    expect(first!.is).toBe('over');
    expect(first!.p.y).toBeCloseTo(1.96, 1);
  });

  it('are two with glass behind: now, or after it', () => {
    const both = chances(shoot(CAGE, v3(0, 1, 2.5), 'corner', -1, 0.2, false, 0), CAGE, -1, null, true).map((c) => c.is);
    expect(both).toContain('glass');
    const f = shoot(CAGE, v3(0, 1, 2.5), 'corner', -1, 0.2, false, 0);
    const [floor, glass] = [f.met.find((m) => m.is === 'floor')!, f.met.find((m) => m.is === 'glass')!];
    expect(glass.t).toBeGreaterThan(floor.t);
    expect(chances(f, CAGE, -1, null, true).find((c) => c.is === 'glass')!.t).toBeGreaterThan(glass.t);
  });
});
