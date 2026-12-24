import { describe, expect, it } from 'vitest';
import { armTime, ballFrom, FIT, Headings } from '../../../src/games/bowling/arm.ts';
import { TIMES } from '../../../src/games/bowling/match.ts';

describe('the ball a swing makes', () => {
  it('is as fast as the arm was', () => {
    const power = (dps: number): number => ballFrom({ dps, twist: 0 }).power;
    expect(power(FIT.slow)).toBe(0);
    expect(power((FIT.slow + FIT.fast) / 2)).toBeCloseTo(0.5);
    expect(power(FIT.fast)).toBe(1);
    expect(power(0)).toBe(0);
    expect(power(3000)).toBe(1);
  });
  it('rolls straight after a small twist, and curves to the side the wrist turned', () => {
    const curve = (twist: number): number => ballFrom({ dps: 500, twist }).curve;
    expect(curve(FIT.still)).toBeCloseTo(0);
    expect(curve(-FIT.still / 2)).toBeCloseTo(0);
    expect(curve(FIT.full)).toBe(1);
    expect(curve(-FIT.full)).toBe(-1);
    expect(curve((FIT.still + FIT.full) / 2)).toBeCloseTo(0.5);
    expect(curve(400)).toBe(1);
  });
});

describe('a crooked swing', () => {
  it('is one unlike the player\u2019s last ones, and matters a little', () => {
    const h = new Headings();
    expect(h.off(170)).toBe(0); // nothing to compare with
    expect(h.off(170)).toBeCloseTo(0);
    expect(h.off(180)).toBeCloseTo(10 * FIT.crooked);
    expect(h.off(undefined)).toBe(0);
  });
  it('knows that 180 and -180 are the same way', () => {
    const h = new Headings();
    h.off(178);
    expect(h.off(-172)).toBeCloseTo(10 * FIT.crooked);
  });
  it('never moves the ball far', () => {
    const h = new Headings();
    h.off(0);
    expect(h.off(-39)).toBeCloseTo(-FIT.most * FIT.crooked);
  });
  it('starts afresh when the player has turned to another side, or the phone\u2019s compass has', () => {
    const h = new Headings();
    h.off(0);
    expect(h.off(90)).toBe(0);
    expect(h.off(90)).toBeCloseTo(0);
  });
});

describe('the arm on the screen', () => {
  it('goes from ready to fully back, and forward to just before the ball goes', () => {
    expect(armTime(0)).toBe(0);
    expect(armTime(1)).toBeCloseTo(0.86);
    expect(armTime(2)).toBeLessThan(TIMES.run[0]);
    for (let s = 0; s < 2; s += 0.1) expect(armTime(s + 0.1)).toBeGreaterThan(armTime(s));
  });
});
