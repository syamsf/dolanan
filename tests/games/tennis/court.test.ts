import { describe, expect, it } from 'vitest';
import { COURT, isInCourt, isInServiceBox, netHeightAt, serverX } from '../../../src/games/tennis/court.ts';
import { v3 } from '../../../src/core/vec.ts';

describe('court', () => {
  it('net height is lowest in the centre and highest at the posts', () => {
    expect(netHeightAt(0)).toBe(0.914);
    expect(netHeightAt(COURT.doublesHalfWidth)).toBeCloseTo(1.07, 10);
  });

  it('line ball is in', () => {
    expect(isInCourt(v3(4.115, 0, -11.885), 1, 'singles')).toBe(true);
  });

  it('doubles alley is out in singles, in in doubles', () => {
    expect(isInCourt(v3(5, 0, -5), 1, 'singles')).toBe(false);
    expect(isInCourt(v3(5, 0, -5), 1, 'doubles')).toBe(true);
  });

  it('serve side x signs', () => {
    expect(serverX(0, 'deuce')).toBeGreaterThan(0);
    expect(serverX(1, 'deuce')).toBeLessThan(0);
    expect(Math.abs(serverX(0, 'ad'))).toBe(1);
  });

  it('deuce serve from team 0 lands in team 1 box at x<0', () => {
    expect(isInServiceBox(v3(-2, 0, -3), 1, 'deuce')).toBe(true);
    expect(isInServiceBox(v3(2, 0, -3), 1, 'deuce')).toBe(false);
    expect(isInServiceBox(v3(-2, 0, -7), 1, 'deuce')).toBe(false);
  });
});
