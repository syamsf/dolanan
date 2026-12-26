import { describe, expect, it } from 'vitest';
import type { GameEvent } from '../../src/core/game.ts';
import { Fans, outBy } from '../../src/core/render/fans.ts';
import { createRng } from '../../src/core/rng.ts';

const hit = (slot = 0, hard = false): GameEvent => ({ type: 'hit', slot, quality: 'good', label: '', hard, pos: { x: 0, y: 1, z: 0 } });
const fans = (): Fans => new Fans([{ x: 0, y: 0, z: 0, turn: 0 }, { x: 5, y: 0, z: 0, turn: 1 }], createRng(1), (s) => s.x === 0);
const run = (f: Fans, phase: string, sec: number): void => { for (let i = 0; i < sec * 60; i++) f.update(phase, 1 / 60); };
const felt = ({ crowd: { mood } }: Fans): string => (Object.keys(mood) as (keyof typeof mood)[]).filter((k) => mood[k] > 0.5).join() || 'nothing';
/** A rally of these hits, the end of it, and what the people feel after that. */
function after(hits: GameEvent[], team: 0 | 1, down?: number | null, z = team ? -5 : 5): string {
  const f = fans();
  run(f, 'serveWait', 1);
  for (const h of hits) { f.onEvent(h); run(f, 'rally', 2.5); }
  if (down !== undefined) f.landed(z, down);
  f.onEvent({ type: 'point', team });
  run(f, 'pointOver', 0.8);
  return felt(f);
}

describe('the people around a court', () => {
  it('clap for a point, are glad for a smash that won or a long rally, and say oh when a ball was just out', () => {
    expect(after([hit(), hit(2)], 1, null)).toBe('claps');
    expect(after([hit(2), hit(0, true)], 0, null)).toBe('joy');
    expect(after([hit(2), hit(0, true)], 1, 0, 2)).toBe('claps'); // into the net
    expect(after(Array.from({ length: 9 }, (_, i) => hit(i % 2 ? 2 : 0)), 1, 0, 2)).toBe('joy'); // the same after a long rally
    expect(after([hit(0, true), hit(2)], 1, null)).toBe('claps'); // it came back
    expect(after(Array.from({ length: 8 }, (_, i) => hit(i % 2 ? 2 : 0)), 1, null)).toBe('joy');
    expect(after([hit(2), hit(0, true)], 1, 0.3)).toBe('oh');
    expect(after([hit(), hit(2)], 0, 0.8)).toBe('claps');
    expect(after([hit()], 1, 0)).toBe('oh'); // a serve in the wrong box
  });

  it('go by where the ball came down first, and not by where it went from there', () => {
    const f = fans();
    f.onEvent(hit());
    f.landed(-3, null);
    f.landed(-7, 0.2);
    f.onEvent({ type: 'point', team: 0 });
    run(f, 'pointOver', 0.8);
    expect(felt(f)).toBe('claps');
  });

  it('are glad when the match is won', () => {
    const f = fans();
    f.onEvent({ type: 'match', team: 1 });
    run(f, 'matchOver', 0.8);
    expect(felt(f)).toBe('joy');
  });

  it('sit still from before a serve until it is hit; whoever is behind the ball for the whole rally', () => {
    const f = fans();
    f.onEvent({ type: 'match', team: 1 });
    run(f, 'pointOver', 0.5);
    expect(f.crowd.stillness).toEqual({ all: 0, behind: 0 });
    run(f, 'serveWait', 0.4);
    expect(f.crowd.stillness).toEqual({ all: 1, behind: 1 });
    run(f, 'toss', 0.5);
    expect(f.crowd.stillness.all).toBe(1);
    f.onEvent(hit());
    run(f, 'toss', 0.4); // on its way
    expect(f.crowd.stillness).toEqual({ all: 0, behind: 1 });
    run(f, 'rally', 3);
    expect(f.crowd.stillness).toEqual({ all: 0, behind: 1 });
    f.onEvent({ type: 'point', team: 0 });
    run(f, 'pointOver', 0.4);
    expect(f.crowd.stillness).toEqual({ all: 0, behind: 0 });
  });

  it('are sorry for a first serve that just missed, and sit still for the second', () => {
    const f = fans();
    run(f, 'serveWait', 1);
    f.onEvent(hit());
    run(f, 'toss', 0.4);
    f.landed(-6.6, 0);
    run(f, 'serveWait', 0.8);
    expect(felt(f)).toBe('oh');
    expect(f.crowd.stillness.all).toBe(0);
    run(f, 'serveWait', 0.7);
    expect(f.crowd.stillness.all).toBe(1);
  });

  it('count the serve also where it is heard of just before it is seen', () => {
    const f = fans();
    run(f, 'serveWait', 1);
    f.onEvent(hit());
    run(f, 'serveWait', 0.05);
    for (let i = 0; i < 7; i++) f.onEvent(hit());
    f.onEvent({ type: 'point', team: 0 });
    run(f, 'pointOver', 0.8);
    expect(felt(f)).toBe('joy');
  });

  it('do not wait for a serve when someone comes in the middle of a rally', () => {
    const f = fans();
    run(f, 'rally', 0.5);
    expect(f.crowd.stillness).toEqual({ all: 0, behind: 1 });
  });

  it('fall quiet and wake up softly, and are done with the last point by the next serve', () => {
    const f = fans();
    f.onEvent({ type: 'match', team: 1 });
    run(f, 'pointOver', 1);
    let was = f.crowd.stillness.all;
    for (let i = 0; i < 60; i++) {
      f.update('serveWait', 1 / 60);
      expect(Math.abs(f.crowd.stillness.all - was)).toBeLessThan(0.06);
      was = f.crowd.stillness.all;
    }
    expect(f.crowd.mood.joy).toBeLessThan(0.05);
  });

  it('begin another match quiet, with nothing left of the last rally', () => {
    const f = fans();
    for (let i = 0; i < 8; i++) f.onEvent(hit());
    f.cut();
    expect(f.crowd.mood).toEqual({ joy: 0, claps: 0, oh: 0 });
    f.onEvent(hit());
    f.onEvent({ type: 'point', team: 0 });
    run(f, 'pointOver', 0.8);
    expect(felt(f)).toBe('claps');
  });
});

it('a ball is out by the way back to the nearest line', () => {
  expect(outBy({ x: 2, z: -5 }, 3, 6)).toBe(0);
  expect(outBy({ x: -3.4, z: 0 }, 3, 6)).toBeCloseTo(0.4, 6);
  expect(outBy({ x: 3.3, z: -6.4 }, 3, 6)).toBeCloseTo(0.5, 6);
});
