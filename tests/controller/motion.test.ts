import { describe, expect, it } from 'vitest';
import { angleBetween, toMotionSample } from '../../src/controller/motion.ts';

const ev = {
  accelerationIncludingGravity: { x: 1, y: -2, z: 9.8 },
  rotationRate: { alpha: 10, beta: 20, gamma: 30 },
};

describe('toMotionSample', () => {
  it('passes gravity through on Android', () => {
    const s = toMotionSample(ev, false, 5)!;
    expect(s.t).toBe(5);
    expect(s.grav).toEqual({ x: 1, y: -2, z: 9.8 });
    expect(s.rot).toEqual({ a: 10, b: 20, g: 30 });
  });
  it('negates gravity on iOS', () => {
    const s = toMotionSample(ev, true, 5)!;
    expect(s.grav).toEqual({ x: -1, y: 2, z: -9.8 });
    expect(s.rot).toEqual({ a: 10, b: 20, g: 30 });
  });
  it('returns null without rotation or gravity', () => {
    expect(toMotionSample({ accelerationIncludingGravity: null, rotationRate: null }, false, 0)).toBeNull();
    expect(toMotionSample({ accelerationIncludingGravity: ev.accelerationIncludingGravity, rotationRate: null }, false, 0)).toBeNull();
    expect(toMotionSample({ accelerationIncludingGravity: { x: null, y: 0, z: 0 }, rotationRate: ev.rotationRate }, false, 0)).toBeNull();
  });
});

describe('angleBetween', () => {
  it('measures degrees', () => {
    expect(angleBetween({ x: 0, y: 0, z: 9.8 }, { x: 0, y: 9.8, z: 0 })).toBeCloseTo(90);
    expect(angleBetween({ x: 0, y: 0, z: 1 }, { x: 0, y: 0, z: 5 })).toBeCloseTo(0);
  });
  it('is 0 for a zero vector', () => {
    expect(angleBetween({ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 })).toBe(0);
  });
});

import { RaiseTrigger } from '../../src/controller/motion.ts';

describe('RaiseTrigger', () => {
  it('does not fire if already above threshold when the prompt appears', () => {
    const r = new RaiseTrigger();
    expect(r.update(80, 45)).toBe(false);
    expect(r.update(90, 45)).toBe(false);
  });
  it('fires once after a below-threshold sample then a raise', () => {
    const r = new RaiseTrigger();
    expect(r.update(10, 45)).toBe(false);
    expect(r.update(60, 45)).toBe(true);
    expect(r.update(70, 45)).toBe(false);
  });
  it('a tap (markSent) blocks the raise', () => {
    const r = new RaiseTrigger();
    r.update(10, 45);
    r.markSent();
    expect(r.update(60, 45)).toBe(false);
  });
  it('reset re-arms for the next prompt', () => {
    const r = new RaiseTrigger();
    r.update(10, 45);
    r.update(60, 45);
    r.reset();
    expect(r.update(60, 45)).toBe(false);
    r.update(10, 45);
    expect(r.update(60, 45)).toBe(true);
  });
});
