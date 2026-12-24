import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { slowLine } from '../../server/slowLine.ts';
import { createRng } from '../../src/core/rng.ts';

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe('a pretend slow line', () => {
  it('delivers everything late, unevenly and in order', () => {
    const got: { n: number; late: number }[] = [];
    const line = slowLine((d) => got.push({ n: Number(d.split(' ')[0]), late: Date.now() - Number(d.split(' ')[1]) }), createRng(2));
    for (let n = 0; n < 600; n++) {
      line(`${n} ${Date.now()}`);
      vi.advanceTimersByTime(33);
    }
    vi.runAllTimers();
    expect(got.map((g) => g.n)).toEqual(got.map((_, i) => i));
    expect(got.length).toBe(600);
    const late = got.map((g) => g.late).sort((a, b) => a - b);
    expect(late[0]).toBeGreaterThanOrEqual(30);
    expect(late[300]).toBeLessThan(200);
    expect(late.at(-1)).toBeGreaterThan(200); // a gap
  });
});
