import { describe, expect, it } from 'vitest';
import { bare, Pace, sharpness, simpler } from '../../src/core/render/pace.ts';

/** `sec` s of pictures that take `ms(steps)` each, on a screen with room for `most` steps: how many steps there were after each change. */
function run(p: Pace, ms: (steps: number, i: number) => number, sec: number, most = 2): number[] {
  const changes: number[] = [];
  for (let t = 0, i = 0; t < sec * 1000; i++) {
    const took = ms(p.steps, i);
    t += took;
    if (p.next(took, p.steps < most)) changes.push(p.steps);
  }
  return changes;
}

describe('the pace of the pictures', () => {
  it('is fine at 50 a second and more, with a slow picture now and then', () => {
    for (const ms of [6.9, 16.7, 20, 20.8]) expect(run(new Pace(), (_, i) => (i % 5 === 0 ? 33 : ms), 60)).toEqual([]);
  });

  it('takes pixels away on a computer that is too slow from its first picture on, no more than it needs', () => {
    expect(run(new Pace(), (n) => 33 * 0.6 ** n, 60)).toEqual([1]);
    expect(run(new Pace(), (n) => 60 * 0.6 ** n, 60)).toEqual([1, 2]);
    expect(run(new Pace(), (n) => 100 * 0.6 ** n, 60)).toEqual([1, 2]); // still slow, but it helps
  });

  it('gives them back when it does not help, and leaves it at that: a screen of 30 a second, a browser that holds back', () => {
    const p = new Pace();
    expect(run(p, () => 33.3, 120)).toEqual([1, 2, 0]);
    p.begin();
    expect(run(p, () => 33.3, 120)).toEqual([]);
  });

  it('tries again once it has been quick', () => {
    const p = new Pace();
    run(p, () => 33.3, 30);
    expect(run(p, () => 16.7, 5)).toEqual([]);
    expect(run(p, (n) => 33 * 0.6 ** n, 30)).toEqual([1]);
  });

  it('gives back only what this try took', () => {
    const p = new Pace();
    run(p, (n) => 33 * 0.6 ** n, 30);
    expect(run(p, () => 40, 60)).toEqual([2, 1]);
  });

  it('starts each sport with all pixels, and does nothing on a screen that has none to give', () => {
    const p = new Pace();
    run(p, (n) => 33 * 0.6 ** n, 30);
    p.begin();
    expect(p.steps).toBe(0);
    expect(run(new Pace(), () => 33, 60, 0)).toEqual([]);
  });

  it('gives up after two steps that did nothing, however many are left', () => {
    expect(run(new Pace(), () => 33.3, 120, 6)).toEqual([1, 2, 0]);
  });

  it('helps the slowest computers too, with less than four pictures a second', () => {
    expect(run(new Pace(), (n) => 600 * 0.6 ** n, 60, 4)).toEqual([1, 2, 3, 4]);
  });

  it('says that it has helped only when it has', () => {
    const [weak, held, fine] = [new Pace(), new Pace(), new Pace()];
    run(weak, (n) => 33 * 0.6 ** n, 3.5);
    expect([weak.steps, weak.helped], 'not known yet').toEqual([1, false]);
    run(weak, (n) => 33 * 0.6 ** n, 10);
    expect([weak.steps, weak.helped]).toEqual([1, true]);
    run(held, () => 33.3, 60);
    run(fine, () => 16.7, 60);
    expect([held.helped, fine.helped]).toEqual([false, false]);
    weak.begin();
    expect(weak.helped).toBe(false);
  });

  it('does not mind a page that was not looked at', () => {
    expect(run(new Pace(), () => 1000, 60)).toEqual([]);
    expect(run(new Pace(), (_, i) => (i % 40 === 0 ? 700 : 16.7), 60), 'something that is loaded now and then').toEqual([]);
    expect(new Pace().next(0, true)).toBe(false);
  });
});

describe('the sharpness', () => {
  const [HD, UHD] = [1920 * 1080, 3840 * 2160];
  it('is that of the screen, at most 2, as long as nothing is slow', () => {
    for (const s of [0.5, 0.67, 0.8, 1, 1.25, 1.5, 2]) for (const area of [1280 * 720, HD, UHD]) expect(sharpness(s, 0, area)).toBe(s);
    expect(sharpness(3, 0, HD)).toBe(2);
    expect(sharpness(0, 0, HD)).toBe(1);
  });
  it('goes down to a quarter of what a screen of 1920 x 1080 has, and never up', () => {
    expect([1, 2, 3, 9].map((n) => sharpness(2, n, HD))).toEqual([1.5, 1.125, 0.84375, 0.5]);
    expect([1, 2, 3, 9].map((n) => sharpness(1, n, HD))).toEqual([0.75, 0.5625, 0.5, 0.5]);
    expect([1, 2, 9].map((n) => sharpness(1, n, UHD))).toEqual([0.75, 0.5625, 0.25]);
    for (const s of [0.5, 0.8, 1]) expect(sharpness(s, 9, 960 * 540)).toBe(s);
  });
});

describe('what goes after the pixels', () => {
  const HD = 1920 * 1080;
  it('are the shadows, one step after the last pixels', () => {
    expect([0, 1, 2, 3, 4, 5].map((n) => bare(1, n, HD))).toEqual([false, false, false, false, true, true]);
    expect([0, 1].map((n) => bare(1, n, 960 * 540)), 'a small window has only those to give').toEqual([false, true]);
  });
  it('is told to the players only when they may see it: below 1920 x 1080', () => {
    expect([0, 1, 2, 3].map((n) => simpler(2, n, HD))).toEqual([false, false, false, true]);
    expect([0, 1].map((n) => simpler(1, n, HD))).toEqual([false, true]);
    expect([0, 1].map((n) => simpler(1, n, 1366 * 768))).toEqual([false, true]);
  });
});
