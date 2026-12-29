import { describe, expect, it } from 'vitest';
import { Fps, fpsColor, WholeFps } from '../../src/core/fps.ts';

describe('the pictures a second in the corner', () => {
  it('are those of the last second, and change twice a second at most', () => {
    const f = new Fps();
    expect(f.shown).toBeNull();
    const seen: (number | null)[] = [];
    for (let i = 0; i < 600; i++) { f.next(1000 / 60); if (seen.at(-1) !== f.shown) seen.push(f.shown); }
    expect(seen).toEqual([null, 60]);
    let changes = 0;
    for (let i = 0, was = f.shown; i < 100; i++) { f.next(i % 2 ? 90 : 110); if (f.shown !== was) { changes++; was = f.shown; } }
    expect(f.shown).toBe(10);
    expect(changes).toBeLessThanOrEqual(20);
  });
  it('tell the truth about a very slow computer, and nothing about a page that was not looked at', () => {
    const f = new Fps();
    for (let i = 0; i < 10; i++) f.next(500);
    expect(f.shown).toBe(2);
    const g = new Fps();
    for (let i = 0; i < 120; i++) g.next(1000 / 60);
    g.next(60_000);
    expect(g.shown).toBe(60);
    for (let i = 0; i < 40; i++) g.next(1000 / 60);
    expect(g.shown).toBe(60);
  });
  it('are green from 50, yellow from 30 and red below', () => {
    expect([144, 50, 49, 30, 29, 1].map(fpsColor)).toEqual(['green', 'green', 'yellow', 'yellow', 'red', 'red']);
  });
});

describe('the pictures a second of a whole match', () => {
  const played = (ms: number, sec: number): WholeFps => { const w = new WholeFps(); for (let t = 0; t < sec * 1000; t += ms) w.next(ms); return w; };
  it('are known after ten seconds of it', () => {
    expect(played(70, 9).fps).toBeNull();
    expect(played(70, 12).fps).toBe(14);
    expect(played(1000 / 60, 12).fps).toBe(60);
  });
  it('leave out the time the page was not looked at', () => {
    const w = played(1000 / 60, 12);
    w.next(300_000);
    expect(w.fps).toBe(60);
  });
});
