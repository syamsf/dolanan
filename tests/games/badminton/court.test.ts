import { describe, expect, it } from 'vitest';
import { BCOURT, courtSign, isInCourt, isInServiceCourt, netHeightAt } from '../../../src/games/badminton/court.ts';
import { v3 } from '../../../src/core/vec.ts';

describe('badminton court', () => {
  it('team 0 right is +x, team 1 right is -x', () => {
    expect(courtSign(0, 'right')).toBe(1);
    expect(courtSign(0, 'left')).toBe(-1);
    expect(courtSign(1, 'right')).toBe(-1);
    expect(courtSign(1, 'left')).toBe(1);
  });

  it('accepts a point in the diagonal service court (via courtSign)', () => {
    const x = 1.0 * courtSign(1, 'right');
    expect(isInServiceCourt(v3(x, 0, -3.0), 1, 'right', 'singles')).toBe(true);
    expect(isInServiceCourt(v3(-x, 0, -3.0), 1, 'right', 'singles')).toBe(false);
  });

  it('rejects short serves and honours the centre line', () => {
    expect(isInServiceCourt(v3(0, 0, -1.5), 1, 'right', 'singles')).toBe(false);
    expect(isInServiceCourt(v3(0, 0, -3.0), 1, 'right', 'singles')).toBe(true);
    expect(isInServiceCourt(v3(0, 0, -3.0), 1, 'left', 'singles')).toBe(true);
  });

  it('long service line differs by mode', () => {
    const x = 1.0 * courtSign(1, 'right');
    expect(isInServiceCourt(v3(x, 0, -6.2), 1, 'right', 'doubles')).toBe(false);
    expect(isInServiceCourt(v3(x, 0, -6.2), 1, 'right', 'singles')).toBe(true);
  });

  it('service court side edge follows the mode width', () => {
    const x = 2.8 * courtSign(0, 'right');
    expect(isInServiceCourt(v3(x, 0, 3), 0, 'right', 'singles')).toBe(false);
    expect(isInServiceCourt(v3(x, 0, 3), 0, 'right', 'doubles')).toBe(true);
  });

  it('isInCourt checks the receiving half and the mode width', () => {
    expect(isInCourt(v3(0, 0, -3), 1, 'singles')).toBe(true);
    expect(isInCourt(v3(0, 0, 3), 1, 'singles')).toBe(false);
    expect(isInCourt(v3(2.8, 0, 3), 0, 'singles')).toBe(false);
    expect(isInCourt(v3(2.8, 0, 3), 0, 'doubles')).toBe(true);
    expect(isInCourt(v3(0, 0, BCOURT.halfLength + 0.1), 0, 'doubles')).toBe(false);
  });

  it('net height runs from centre to posts', () => {
    expect(netHeightAt(0)).toBeCloseTo(1.524, 6);
    expect(netHeightAt(3.05)).toBeCloseTo(1.55, 6);
    expect(netHeightAt(-3.05)).toBeCloseTo(1.55, 6);
  });
});
