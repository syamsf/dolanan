import { describe, expect, it } from 'vitest';
import { byItself, Move, type Job } from '../../../src/games/shell/moves.ts';

/** The whole of it by itself, `fps` steps a second: how long it took, and all that was said. */
function alone(job: Job, fps: number): { sec: number; said: string[]; ks: number[] } {
  const m = new Move(job);
  const said: string[] = [];
  const ks: number[] = [];
  let n = 0;
  while (!m.done && n < 10 * fps) {
    n++;
    const what = m.to(byItself(job, n / fps), 1 / fps);
    if (what) said.push(what);
    ks.push(m.k);
  }
  return { sec: n / fps, said, ks };
}

describe('the saw', () => {
  it.each([30, 60, 144])('takes about two and a half seconds by itself, at %i steps a second', (fps) => {
    const { sec, said, ks } = alone('saw', fps);
    expect(sec).toBeGreaterThan(2.3);
    expect(sec).toBeLessThan(2.9);
    expect(ks.every((k, i) => k >= (ks[i - 1] ?? 0))).toBe(true);
    expect(said.at(-1)).toBe('done');
    expect(said.filter((s) => s === 'stroke').length).toBeGreaterThanOrEqual(11);
  });
  it('goes as far at any frame rate, give or take a stroke', () => {
    const at = [30, 60, 144].map((fps) => alone('saw', fps).ks[Math.round(1.5 * fps) - 1]!);
    expect(Math.max(...at) - Math.min(...at)).toBeLessThan(1 / 13);
  });
  it('is not sawn by a hand that only trembles, however long, nor does that help a stroke on', () => {
    const m = new Move('saw');
    for (let i = 0; i < 5000; i++) expect(m.to(i % 2 ? 0.14 : -0.14, 0.05)).toBeNull();
    expect(m.k).toBe(0);
  });
  it('counts the way the hand goes, both ways', () => {
    const m = new Move('saw');
    const to = (x: number): void => { m.to(x, 0.25); };
    to(1);
    for (const x of [-1, 1, -1, 1, -1]) to(x);
    expect(m.k).toBeGreaterThan(0.84);
    expect(m.k).toBeLessThan(0.86);
    expect(m.to(1, 0.25)).toBe('done');
    expect([m.k, m.done]).toEqual([1, true]);
  });
});

describe('the pump', () => {
  it.each([30, 60, 144])('takes about half a second by itself, at %i steps a second', (fps) => {
    const { sec, said } = alone('pump', fps);
    expect(sec).toBeGreaterThan(0.4);
    expect(sec).toBeLessThan(0.8);
    expect(said).toEqual(['open', 'done']);
  });
  it('opens at the back, once, and is done at the front', () => {
    const m = new Move('pump');
    expect([-0.3, -0.54, -0.56, -0.9, -0.4, -0.7, -0.19].map((x) => m.to(x, 0.02))).toEqual([null, null, 'open', null, null, null, null]);
    expect([m.opened, m.done]).toEqual([true, false]);
    expect(m.to(-0.17, 0.02)).toBe('done');
  });
  it('does not begin at the front', () => {
    const m = new Move('pump');
    for (const x of [0, 1, 0, 1]) expect(m.to(x, 0.02)).toBeNull();
    expect([m.k, m.done]).toEqual([0, false]);
  });
});

it('says nothing once it is done, and nothing in no time', () => {
  const m = new Move('saw');
  expect(m.to(1, 0)).toBeNull();
  expect(m.k).toBe(0);
  for (let i = 0; i < 20; i++) m.to(i % 2 ? 1 : -1, 0.1);
  expect(m.to(1, 0.1)).toBeNull();
  expect([m.k, m.done]).toEqual([1, true]);
});
