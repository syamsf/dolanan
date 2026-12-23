import { describe, expect, it } from 'vitest';
import { Shake } from '../../src/core/shake.ts';

const DT = 1 / 60;
const size = (o: { x: number; y: number }): number => Math.hypot(o.x, o.y);

describe('Shake', () => {
  it('is still until a hard hit, then moves, then is exactly still again within 0.35 s', () => {
    const s = new Shake();
    expect(s.step(DT)).toEqual({ x: 0, y: 0 });
    s.hit();
    let most = 0;
    for (let t = 0; t < 0.35; t += DT) most = Math.max(most, size(s.step(DT)));
    expect(most).toBeGreaterThan(0.02);
    expect(s.step(DT)).toEqual({ x: 0, y: 0 });
  });

  it('never moves the camera more than 9 cm each way, however many hits land together', () => {
    const s = new Shake();
    for (let i = 0; i < 200; i++) {
      if (i % 3 === 0) s.hit();
      const o = s.step(DT);
      expect(Math.max(Math.abs(o.x), Math.abs(o.y))).toBeLessThanOrEqual(0.09);
    }
  });

  it('stop ends it at once', () => {
    const s = new Shake();
    s.hit();
    s.step(DT);
    s.stop();
    expect(s.step(DT)).toEqual({ x: 0, y: 0 });
  });
});
