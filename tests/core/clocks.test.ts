import { describe, expect, it } from 'vitest';
import { PhoneClocks } from '../../src/core/clocks.ts';

describe('PhoneClocks', () => {
  it('ageSec falls back to 0 before any pong, and for unknown phones', () => {
    const c = new PhoneClocks();
    c.reset('p1');
    expect(c.ageSec('p1', 123_456, 1000)).toBe(0);
    expect(c.ageSec('nobody', 5, 1000)).toBe(0);
    expect(c.rtt('p1')).toBeNull();
  });

  it('converts a phone timestamp to host time and returns how long ago it was', () => {
    const c = new PhoneClocks();
    c.reset('p1');
    // phone clock = host clock + 5000; 20 ms symmetric round trip
    c.pong('p1', 1000, 6010, 1020);
    expect(c.rtt('p1')).toBe(20);
    // the swing happened at host 1100 (phone 6100); host now 1180 → 0.08 s ago
    expect(c.ageSec('p1', 6100, 1180)).toBeCloseTo(0.08, 6);
    // a timestamp from the future clamps to 0
    expect(c.ageSec('p1', 7000, 1180)).toBe(0);
  });

  it('knows the round trips of both ways apart, and learns the clock from both', () => {
    const c = new PhoneClocks();
    c.reset('p1');
    for (let i = 0; i < 5; i++) {
      c.pong('p1', 1000 * i, 1000 * i + 5000 + 90, 1000 * i + 120); // 30 ms askew: the way back is quicker
      c.pong('p1', 1000 * i, 1000 * i + 5000 + 5, 1000 * i + 10, true);
    }
    expect([c.rtt('p1'), c.rtt('p1', true), c.rtt('nobody', true)]).toEqual([120, 10, null]);
    expect(c.ageSec('p1', 15_000, 10_020)).toBeCloseTo(0.02, 6);
    c.reset('p1');
    expect(c.rtt('p1', true)).toBeNull();
  });

  it('knows how long slow swings take lately, and lets one alone be chance', () => {
    const c = new PhoneClocks();
    c.reset('p1');
    expect(c.slow('p1')).toBe(0);
    c.swung('p1', 0.9);
    expect(c.slow('p1')).toBe(0);
    c.swung('p1', 0.2);
    c.swung('p1', 0.05);
    expect(c.slow('p1')).toBe(0.2);
    for (let i = 0; i < 10; i++) c.swung('p1', 0.04);
    expect(c.slow('p1')).toBe(0.04);
    c.swung('nobody', 1);
    expect(c.slow('nobody')).toBe(0);
  });

  it('phoneTime runs evenly, also when the estimate of its clock changes', () => {
    const c = new PhoneClocks();
    c.reset('p1');
    expect(c.phoneTime('p1', 1000)).toBeNull();
    c.pong('p1', 1000, 6010, 1020);
    expect(c.phoneTime('p1', 1030)).toBeCloseTo(6030, 6);
    for (let i = 0; i < 9; i++) c.pong('p1', 1040, 6051, 1050); // now 5006 ahead of the host
    let was = 6030;
    for (let now = 1050; now < 2050; now += 20) {
      const t = c.phoneTime('p1', now)!;
      expect(Math.abs(t - was - 20)).toBeLessThan(0.7);
      was = t;
    }
    expect(was).toBeCloseTo(2030 + 5006, 1);
    c.reset('p1');
    c.pong('p1', 3000, 10, 3000); // the phone was started again
    expect(c.phoneTime('p1', 3010)).toBeCloseTo(20, 6);
  });

  it('reset discards old samples (a reloaded phone has a new clock origin); remove forgets the phone', () => {
    const c = new PhoneClocks();
    c.reset('p1');
    c.pong('p1', 1000, 6010, 1020);
    c.reset('p1');
    expect(c.rtt('p1')).toBeNull();
    expect(c.ageSec('p1', 6100, 1180)).toBe(0);
    c.pong('p1', 1000, 6010, 1020);
    c.remove('p1');
    expect(c.has('p1')).toBe(false);
    c.pong('p1', 1000, 6010, 1020); // a late pong for a removed phone is ignored
    expect(c.has('p1')).toBe(false);
  });

  it('rtt is the median of the last 5 round trips, so one jittery sample does not flip the dot', () => {
    const c = new PhoneClocks();
    c.reset('p1');
    for (const rtt of [40, 200, 45, 50, 300]) c.pong('p1', 1000, 6000, 1000 + rtt);
    expect(c.rtt('p1')).toBe(50);
    c.pong('p1', 1000, 6000, 1170); // window is now 200, 45, 50, 300, 170
    expect(c.rtt('p1')).toBe(170);
    c.reset('p1');
    c.pong('p1', 0, 0, 30);
    c.pong('p1', 0, 0, 80);
    expect(c.rtt('p1')).toBe(55); // even count: mean of the middle two
  });
});

