import { describe, expect, it } from 'vitest';
import { AimCache, MIN_SEPARATION_DEG, aimLane, aimText, aimToSave, learnAim, type AimProfile, type Lane } from '../../src/core/aim.ts';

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

describe('AimCache', () => {
  const p: AimProfile = { left: -25, middle: 35, right: 83 };

  it('keeps one profile per game and phone, and knows which it has asked about', () => {
    const c = new AimCache();
    expect(c.known('tennis', 'c1')).toBe(false);
    expect(c.get('tennis', 'c1')).toBeNull();
    c.loaded('tennis', 'c1', p);
    expect(c.known('tennis', 'c1')).toBe(true);
    expect(c.get('tennis', 'c1')).toEqual(p);
    expect(c.get('badminton', 'c1')).toBeNull();
    expect(c.get('tennis', 'c2')).toBeNull();
    c.loaded('tennis', 'c2', null);
    expect(c.known('tennis', 'c2')).toBe(true);
  });

  it('asks again after a failed load, so a database started later is still used', () => {
    const c = new AimCache();
    c.loaded('tennis', 'c1', null, true);
    expect(c.known('tennis', 'c1')).toBe(false);
    c.loaded('tennis', 'c1', p);
    expect(c.get('tennis', 'c1')).toEqual(p);
  });

  it('lets a late database reply not undo an aim this host just learned', () => {
    const c = new AimCache();
    c.learned('tennis', 'c1', p);
    c.loaded('tennis', 'c1', null);
    expect(c.get('tennis', 'c1')).toEqual(p);
    c.learned('tennis', 'c1', null);
    expect(c.get('tennis', 'c1')).toBeNull();
  });
});

describe('after calibration', () => {
  const p: AimProfile = { left: -25.4, middle: 35, right: 83.6 };

  it('saves a learned aim, drops it when the aims were too close, and keeps it when the aim steps were skipped', () => {
    expect(aimToSave({ profile: p })).toEqual(p);
    expect(aimToSave({ tooClose: ['middle', 'right'] })).toBeNull();
    expect(aimToSave(null)).toBeUndefined();
  });

  it('tells the player what it learned', () => {
    expect(aimText({ profile: p }, true)).toBe('aim: left \u221225\u00b0  middle +35\u00b0  right +84\u00b0 \u2713');
    expect(aimText({ tooClose: ['middle', 'right'] }, true)).toBe('aim: middle and right too close to tell apart: matches aim by timing');
    expect(aimText(null, true)).toBe('aim: not enough forehands to learn: matches aim by timing');
    expect(aimText(null, false)).toBeNull();
  });
});
