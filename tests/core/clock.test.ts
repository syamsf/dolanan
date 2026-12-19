import { describe, expect, it } from 'vitest';
import { ClockSync } from '../../src/core/clock.ts';
import { createRng } from '../../src/core/rng.ts';

const PHONE_OFFSET = 5000;

/** One ping round trip with an RTT of 10..80 ms split unevenly between legs. */
function ping(sync: ClockSync, hostNow: number, rng: () => number): void {
  const rtt = 10 + rng() * 70;
  const outLeg = rtt * rng();
  const h0 = hostNow;
  const p = h0 + outLeg + PHONE_OFFSET;
  const h1 = h0 + rtt;
  sync.addSample(h0, p, h1);
}

describe('ClockSync', () => {
  it('offset() is null with no samples', () => {
    const sync = new ClockSync();
    expect(sync.offset()).toBeNull();
    expect(sync.toHostTime(123)).toBeNull();
  });

  it('estimates a +5000 ms phone offset within 10 ms after 20 jittery samples', () => {
    const rng = createRng(42);
    const sync = new ClockSync();
    for (let i = 0; i < 20; i++) ping(sync, 1000 + i * 250, rng);
    const off = sync.offset();
    expect(off).not.toBeNull();
    expect(Math.abs((off as number) - PHONE_OFFSET)).toBeLessThan(10);
  });

  it('toHostTime(p) equals p - offset', () => {
    const rng = createRng(7);
    const sync = new ClockSync();
    for (let i = 0; i < 20; i++) ping(sync, i * 100, rng);
    const off = sync.offset() as number;
    expect(sync.toHostTime(90_000)).toBe(90_000 - off);
  });

  it('uses only the last 20 samples', () => {
    const sync = new ClockSync();
    // 20 old low-RTT samples with a stale offset of 1000 ms ...
    for (let i = 0; i < 20; i++) sync.addSample(i, i + 1 + 1000, i + 2);
    // ... then 20 higher-RTT samples with the current offset of 5000 ms.
    for (let i = 0; i < 20; i++) sync.addSample(100 + i, 100 + i + 20 + 5000, 100 + i + 40);
    expect(sync.offset()).toBe(5000);
  });
});
