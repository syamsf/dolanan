import { describe, expect, it } from 'vitest';
import { createRng } from '../../../src/core/rng.ts';
import { v3 } from '../../../src/core/vec.ts';
import { netHeightAt } from '../../../src/games/badminton/court.ts';
import { simulateShuttle, type Shuttle } from '../../../src/games/badminton/shuttle.ts';
import {
  CAP,
  ZONE,
  dirX,
  pickShot,
  resolveShot,
  solveShuttle,
  type BShot,
} from '../../../src/games/badminton/shots.ts';

describe('pickShot', () => {
  it.each([
    [60, 0.8, 2.5, 'smash'], [60, 0.3, 2.5, 'clear'], [60, 0.8, 1.5, 'clear'],
    [0, 0.9, 1.2, 'drive'], [-40, 0.7, 0.6, 'lift'], [-40, 0.2, 0.6, 'drop'],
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
  // From the brief's contact points (4 m behind the net) the speed caps limit reach: a clear
  // only reaches the near end of its zone, a lift falls short of its zone and a drop only lands
  // 1.1 m past the net. These are the farthest targets that still meet every check.
  const cases: [BShot, number, number][] = [
    ['smash', 3.0, -1.5], ['smash', 4.0, 0.5], ['smash', 5.0, 1.5],
    ['clear', 5.6, -1.5], ['clear', 5.6, 0.5], ['clear', 5.6, 1.5],
    ['drive', 3.5, -1.5], ['drive', 4.5, 0.5], ['drive', 5.5, 1.5],
    ['lift', 4.0, -1.5], ['lift', 4.4, 0.5], ['lift', 4.0, 1.5],
    ['drop', 1.1, 0.5], ['drop', 1.1, 1.0], ['drop', 1.2, 0.5],
  ];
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
    const launch = solveShuttle(v3(0.5, 0.5, 4), v3(0, 0, -6.4), 'lift');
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
