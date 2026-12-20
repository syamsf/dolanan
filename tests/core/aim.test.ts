import { describe, expect, it } from 'vitest';
import { AimStore, MIN_SEPARATION_DEG, aimLane, aimName, aimText, learnAim, rememberAim, type AimProfile, type Lane } from '../../src/core/aim.ts';

const samples = (lane: Lane, ...points: number[]) => points.map((point) => ({ lane, point }));

describe('learnAim', () => {
  it('needs 20 degrees between aims', () => { expect(MIN_SEPARATION_DEG).toBe(20); });

  it('learns the median direction of each aim, so one stray swing does not move it', () => {
    // The 12:09 calibration run's forehands.
    const r = learnAim([
      ...samples('left', 2, -25, -35, -24, -62),
      ...samples('middle', 36, 35, 23, 34, 116),
      ...samples('right', 83, 87, 82, 82, 87),
    ]);
    expect(r).toEqual({ profile: { left: -25, middle: 35, right: 83 } });
  });

  it('works across the ±180° seam', () => {
    const r = learnAim([...samples('left', 170, 178), ...samples('middle', -160, -150), ...samples('right', -120, -110)]);
    expect(r && 'profile' in r).toBe(true);
    const p = (r as { profile: AimProfile }).profile;
    expect(p.left).toBeCloseTo(174, 6);
    expect(p.middle).toBeCloseTo(-155, 6);
    expect(p.right).toBeCloseTo(-115, 6);
  });

  it('needs two swings for every aim', () => {
    expect(learnAim([...samples('left', 0, 2), ...samples('middle', 40, 42), ...samples('right', 90)])).toBeNull();
    expect(learnAim([])).toBeNull();
  });

  it('names the two aims that are too close to tell apart', () => {
    expect(learnAim([...samples('left', -30, -30), ...samples('middle', 40, 40), ...samples('right', 55, 55)]))
      .toEqual({ tooClose: ['middle', 'right'] });
  });
});

describe('aimLane', () => {
  const p: AimProfile = { left: -25, middle: 35, right: 83 };

  it('picks the nearest learned aim', () => {
    expect(aimLane(p, -60, 'fore')).toBe('left');
    expect(aimLane(p, 10, 'fore')).toBe('middle');
    expect(aimLane(p, 70, 'fore')).toBe('right');
    expect(aimLane(p, 140, 'fore')).toBe('right');
  });

  it('measures the nearest the short way round the circle', () => {
    expect(aimLane({ left: 170, middle: -150, right: -90 }, -178, 'fore')).toBe('left');
  });

  it('is no lane when the swing is far from all of them', () => {
    expect(aimLane(p, -80, 'fore')).toBe('left'); // 55 degrees from left
    expect(aimLane(p, -90, 'fore')).toBeUndefined(); // 65 degrees from left
    expect(aimLane(p, 150, 'fore')).toBeUndefined();
  });

  it('is forehands only, and needs a profile and a reading', () => {
    expect(aimLane(p, 70, 'back')).toBeUndefined();
    expect(aimLane(p, 70, 'auto')).toBeUndefined();
    expect(aimLane(null, 70, 'fore')).toBeUndefined();
    expect(aimLane(p, undefined, 'fore')).toBeUndefined();
  });
});

describe('AimStore', () => {
  const memory = () => {
    const m = new Map<string, string>();
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), m };
  };

  it('keeps one profile per game and player name', () => {
    const s = new AimStore(memory());
    const p: AimProfile = { left: -25, middle: 35, right: 83 };
    s.set('tennis', 'Ann', p);
    expect(s.get('tennis', 'Ann')).toEqual(p);
    expect(s.get('tennis', 'Bob')).toBeNull();
    expect(s.get('badminton', 'Ann')).toBeNull();
    s.clear('tennis', 'Ann');
    expect(s.get('tennis', 'Ann')).toBeNull();
  });

  it('reads a damaged entry as none', () => {
    const mem = memory();
    const s = new AimStore(mem);
    mem.setItem('aim:tennis:Ann', '{"left":"x"}');
    expect(s.get('tennis', 'Ann')).toBeNull();
    mem.setItem('aim:tennis:Ann', 'not json');
    expect(s.get('tennis', 'Ann')).toBeNull();
  });

  it('reads none when storage is unavailable', () => {
    const s = new AimStore({ getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); }, removeItem: () => {} });
    expect(s.get('tennis', 'Ann')).toBeNull();
    expect(() => s.set('tennis', 'Ann', { left: 0, middle: 30, right: 60 })).not.toThrow();
  });
});

describe('after calibration', () => {
  const p: AimProfile = { left: -25.4, middle: 35, right: 83.6 };
  const store = () => {
    const m = new Map<string, string>();
    return new AimStore({ getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) });
  };

  it('saves a learned aim, drops it when the aims were too close, and keeps it when the aim steps were skipped', () => {
    const s = store();
    rememberAim(s, 'tennis', 'Ann', { profile: p });
    expect(s.get('tennis', 'Ann')).toEqual(p);
    rememberAim(s, 'tennis', 'Ann', null);
    expect(s.get('tennis', 'Ann')).toEqual(p);
    rememberAim(s, 'tennis', 'Ann', { tooClose: ['middle', 'right'] });
    expect(s.get('tennis', 'Ann')).toBeNull();
  });

  it('tells the player what it learned', () => {
    expect(aimText({ profile: p }, true)).toBe('aim: left \u221225\u00b0  middle +35\u00b0  right +84\u00b0 \u2713');
    expect(aimText({ tooClose: ['middle', 'right'] }, true)).toBe('aim: middle and right too close to tell apart: matches aim by timing');
    expect(aimText(null, true)).toBe('aim: not enough forehands to learn: matches aim by timing');
    expect(aimText(null, false)).toBeNull();
  });
});

describe('aimName', () => {
  const players = [
    { clientId: 'a', name: 'Ann' }, { clientId: 'b', name: 'Sam' }, { clientId: 'c', name: 'Sam' }, { clientId: 'd', name: 'Player 2' },
  ];

  it('is the player\u2019s own name', () => { expect(aimName(players, 'a')).toBe('Ann'); });

  it('is none when the name is shared, a default one, or the player is unknown', () => {
    expect(aimName(players, 'b')).toBeNull();
    expect(aimName(players, 'c')).toBeNull();
    expect(aimName(players, 'd')).toBeNull();
    expect(aimName(players, 'zz')).toBeNull();
  });
});
