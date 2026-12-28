import { describe, expect, it } from 'vitest';
import { Twice } from '../../src/host/twice.ts';

describe('a key that asks first', () => {
  it('does it at the second press, and asks until then', () => {
    const t = new Twice(3000);
    expect(t.asking(0)).toBe(false);
    expect(t.press(1000)).toBe(false);
    expect([t.asking(1000), t.asking(3999)]).toEqual([true, true]);
    expect(t.press(3999)).toBe(true);
    expect(t.asking(4000)).toBe(false); // it was done
  });
  it('asks anew when the second comes too late', () => {
    const t = new Twice(3000);
    t.press(0);
    expect(t.asking(3001)).toBe(false);
    expect(t.press(3001)).toBe(false);
    expect(t.press(3002)).toBe(true);
  });
  it('forgets that it asked', () => {
    const t = new Twice(3000);
    t.press(0);
    t.forget();
    expect([t.asking(1), t.press(2)]).toEqual([false, false]);
  });
});
