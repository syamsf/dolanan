import { describe, expect, it } from 'vitest';
import { createRng } from '../../../src/core/rng.ts';
import { v3 } from '../../../src/core/vec.ts';
import { netHeightAt } from '../../../src/games/badminton/court.ts';
import { simulateShuttle, type Shuttle } from '../../../src/games/badminton/shuttle.ts';
import {
  CAP,
  ZONE,
  TIP,
  dirX,
  hitZone,
  pickShot,
  tipZone,
  resolveShot,
  solveShuttle,
  type BShot,
} from '../../../src/games/badminton/shots.ts';

describe('hitZone: the shuttle\u2019s height picks the zone, the tip only near a boundary', () => {
  it.each([
    // well above or below a line: height alone
    [-40, 3.0, 'overhead'], [60, 0.5, 'underhand'], [60, 1.6, 'middle'], [-40, 1.6, 'middle'],
    // within NEAR of the overhead line (2.2 m)
    [60, 2.3, 'overhead'], [0, 2.3, 'middle'], [60, 2.0, 'overhead'], [0, 2.0, 'middle'],
    // within NEAR of the underhand line (1.0 m)
    [-40, 1.1, 'underhand'], [0, 1.1, 'middle'], [-40, 0.8, 'underhand'], [0, 0.8, 'middle'],
    // no tip: the height lines alone
    [undefined, 2.3, 'overhead'], [undefined, 2.1, 'middle'], [undefined, 0.9, 'underhand'],
  ] as const)('hitZone(%s, %s) = %s', (tip, y, zone) => {
    expect(hitZone(tip, y)).toBe(zone);
  });

  it('tipZone is the phone\u2019s own read', () => {
    expect([tipZone(TIP.over), tipZone(TIP.over - 1), tipZone(TIP.under), tipZone(TIP.under - 1)]).toEqual(['overhead', 'middle', 'middle', 'underhand']);
  });
});

describe('pickShot', () => {
  it.each([
    [60, 0.8, 2.5, 'smash'], [60, 0.3, 2.5, 'clear'], [60, 0.8, 1.5, 'drive'],
    [0, 0.9, 1.2, 'drive'], [-40, 0.7, 0.6, 'lift'], [-40, 0.2, 0.6, 'drop'],
    [-40, 0.9, 3.0, 'smash'], [60, 0.7, 0.5, 'lift'],
    [undefined, 0.8, 2.5, 'smash'], [undefined, 0.4, 1.5, 'drive'], [undefined, 0.3, 0.5, 'drop'],
  ] as const)('pickShot(%s, %s, %s) = %s', (tip, power, y, shot) => {
    expect(pickShot(tip, power, y)).toBe(shot);
  });
});

const HEIGHTS: Record<string, number> = { smash: 2.6, clear: 2.6, drive: 1.2, lift: 0.5, drop: 0.5 };

function measure(l: Shuttle) {
  const s: Shuttle = { pos: { ...l.pos }, vel: { ...l.vel } };
  let apex = s.pos.y;
  let cross: number | null = null;
  let prevZ = s.pos.z;
  let prevPos = { ...s.pos };
  simulateShuttle(s, 10, (b) => {
    apex = Math.max(apex, b.pos.y);
    if (cross === null && prevZ > 0 && b.pos.z <= 0) {
      const f = prevZ / (prevZ - b.pos.z);
      cross = prevPos.y + (b.pos.y - prevPos.y) * f - netHeightAt(b.pos.x);
    }
    prevZ = b.pos.z;
    prevPos = { ...b.pos };
  });
  return { land: s.pos, apex, cross: cross as number | null };
}

describe('solveShuttle', () => {
  const zoneCases: [BShot, number, number][] = [];
  for (const shot of ['smash', 'clear', 'drive', 'lift', 'drop'] as const) {
    for (const p of [0, 0.5, 1]) {
      const [d0, d1] = ZONE[shot];
      for (const tx of [-1.5, 1.0]) zoneCases.push([shot, d0 + (d1 - d0) * p, tx]);
    }
  }
  const cases = zoneCases;
  it.each(cases)('%s to depth %s, x %s', (shot, depth, tx) => {
    const target = v3(tx, 0, -depth);
    const launch = solveShuttle(v3(0.5, HEIGHTS[shot], 4.0), target, shot);
    const m = measure(launch);
    expect(Math.hypot(m.land.x - target.x, m.land.z - target.z)).toBeLessThan(0.35);
    expect(m.cross).not.toBeNull();
    expect(m.cross as number).toBeGreaterThan(0.05);
    expect(Math.hypot(launch.vel.x, launch.vel.y, launch.vel.z)).toBeLessThanOrEqual(CAP[shot] + 1e-6);
    if (shot === 'smash') expect(launch.vel.y).toBeLessThan(0);
    if (shot === 'clear') expect(m.apex).toBeGreaterThanOrEqual(5.0);
    if (shot === 'lift') expect(m.apex).toBeGreaterThanOrEqual(4.0);
    if (shot === 'drive') expect(m.apex).toBeLessThanOrEqual(2.6);
    if (shot === 'drop') expect(-m.land.z).toBeLessThanOrEqual(2.2);
  });

  it('a target beyond the speed cap gets the cap, not a crash', () => {
    const launch = solveShuttle(v3(0.5, 0.5, 4), v3(0, 0, -30), 'lift');
    expect(Math.hypot(launch.vel.x, launch.vel.y, launch.vel.z)).toBeLessThanOrEqual(CAP.lift + 1e-6);
    expect(launch.vel.z).toBeLessThan(0);
  });

  it.each(['serveShort', 'serveLong'] as BShot[])('%s lands in its zone and clears the net', (shot) => {
    const target = v3(-1, 0, -ZONE[shot][0] - 0.2);
    const launch = solveShuttle(v3(0.5, 1.0, 1.5), target, shot);
    const m = measure(launch);
    expect(Math.hypot(m.land.x - target.x, m.land.z - target.z)).toBeLessThan(0.35);
    expect(m.cross as number).toBeGreaterThan(0.05);
  });
});

describe('dirX', () => {
  it('late goes down the line on the hitter side, early the other way', () => {
    expect(dirX(0.15, 2.0, 0, 3.05)).toBeGreaterThan(0);
    expect(dirX(-0.15, 2.0, 0, 3.05)).toBeLessThan(0);
  });
  it('near the centre uses the team forehand sign', () => {
    expect(dirX(0.15, 0, 0, 3.05)).toBeGreaterThan(0);
    expect(dirX(0.15, 0, 1, 3.05)).toBeLessThan(0);
  });
});

describe('resolveShot', () => {
  const base = { power: 0.8, hitPos: v3(0.5, 2.6, 4), team: 0 as const, mode: 'doubles' as const, tip: 60 };
  it('misses outside the window', () => {
    expect(resolveShot({ ...base, dt: 0.3 }, createRng(1))).toBeNull();
  });
  it('grades quality by timing and lands perfect shots on target', () => {
    const r = resolveShot({ ...base, dt: 0.02 }, createRng(1))!;
    expect(r.quality).toBe('perfect');
    expect(r.shot).toBe('smash');
    expect(r.target.z).toBeLessThan(0);
    expect(resolveShot({ ...base, dt: 0.1 }, createRng(1))!.quality).toBe('good');
    expect(resolveShot({ ...base, dt: 0.2 }, createRng(1))!.quality).toBe('weak');
  });
  it('a given shot skips pickShot', () => {
    expect(resolveShot({ ...base, dt: 0, shot: 'drop' }, createRng(1))!.shot).toBe('drop');
  });
});

describe('a level swing at a shuttle met low and close to the net', () => {
  const swing = { dt: 0.01, tip: 20, team: 0 as const, mode: 'singles' as const };
  const lands = (s: Shuttle): number => { const f = { pos: { ...s.pos }, vel: { ...s.vel } }; simulateShuttle(f, 10, () => {}); return f.pos.z; };

  it('gets over: a hard one is lifted, a soft one dropped', () => {
    for (const z of [0.6, 1, 1.5]) for (const y of [0.76, 0.8, 0.9]) for (const power of [0.3, 0.45, 0.6, 1]) {
      const r = resolveShot({ ...swing, power, hitPos: v3(0.4, y, z) }, createRng(1))!;
      expect(lands(r.launch), `${r.shot} at ${power} from ${y} m high, ${z} m back`).toBeLessThan(0);
    }
    expect(resolveShot({ ...swing, power: 0.9, hitPos: v3(0, 0.8, 1) }, createRng(1))!.shot).toBe('lift');
    expect(resolveShot({ ...swing, power: 0.4, hitPos: v3(0, 0.8, 1) }, createRng(1))!.shot).toBe('drop');
  });

  it('gets over from the far side too', () => {
    const r = resolveShot({ ...swing, team: 1, power: 0.9, hitPos: v3(0, 0.8, -1) }, createRng(1))!;
    expect([r.shot, lands(r.launch) > 0]).toEqual(['lift', true]);
  });

  it('is still a drive wherever a drive clears the net', () => {
    for (const [y, z] of [[0.8, 3], [1.1, 1.5], [1.5, 1.5]] as const) {
      expect(resolveShot({ ...swing, power: 0.8, hitPos: v3(0, y, z) }, createRng(1))!.shot).toBe('drive');
    }
  });
});

describe('the slower shuttle', () => {
  // As it was with a real shuttle's fall: height hit at, m from the net to it and to where it lands; then s to the floor, the highest point and the height over the net, m.
  const REAL: Record<BShot, readonly [number, number, number, number, number, number]> = {
    smash: [2.5, 4, 4, 0.55, 2.43, 1.61],
    clear: [2.5, 5, 6, 1.867, 5.28, 4.94],
    drive: [1.6, 4, 4.5, 0.85, 1.72, 1.7],
    lift: [0.8, 3, 6, 1.733, 4.13, 3.09],
    drop: [2.5, 4, 1.4, 0.942, 2.54, 1.64],
    serveShort: [1, 2.2, 2.3, 0.967, 1.63, 1.63],
    serveLong: [1, 2.2, 5.5, 1.625, 3.68, 2.72],
  };
  it.each(Object.entries(REAL) as [BShot, (typeof REAL)[BShot]][])('takes 1.195 times as long on the same path: %s', (shot, [y, z, depth, sec, top, net]) => {
    const s = solveShuttle(v3(0, y, z), v3(1, 0, -depth), shot);
    const got = { sec: 0, top: 0, net: 0 };
    let before = z;
    simulateShuttle(s, 10, (at, t) => {
      got.sec = t;
      got.top = Math.max(got.top, at.pos.y);
      if (before > 0 && at.pos.z <= 0) got.net = at.pos.y;
      before = at.pos.z;
    });
    expect(got.sec / sec).toBeGreaterThan(1.18);
    expect(got.sec / sec).toBeLessThan(1.21);
    expect(Math.abs(got.top - top)).toBeLessThan(0.05);
    expect(Math.abs(got.net - net)).toBeLessThan(0.05);
    expect(Math.hypot(s.pos.x - 1, s.pos.z + depth)).toBeLessThan(0.05);
  });
});
