import { describe, expect, it } from 'vitest';
import { PhoneClocks } from '../../src/host/clocks.ts';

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

