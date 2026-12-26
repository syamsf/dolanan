import { describe, expect, it } from 'vitest';
import type { GameEvent, GameView } from '../../src/core/game.ts';
import { Tape } from '../../src/core/render/tape.ts';
import type { ReplayView } from '../../src/core/replay.ts';
import { v3 } from '../../src/core/vec.ts';
import { tennis } from '../../src/games/tennis/index.ts';

const STEP = 1 / 60;
const base = tennis.createMatch({ mode: 'singles', length: 1, controllers: {}, difficulty: 'normal', seed: 1 }).view;
const at = (clock: number): GameView => ({ ...base, atServeBoundary: false, clock, ball: v3(0, 1, 0) });
const how = { blend: tennis.blend, ball: (v: unknown) => v } as never;
const bounce = (z: number): GameEvent => ({ type: 'fx', name: 'bounce', pos: v3(0, 0, z), data: { inside: true } });

describe('what a screen keeps of a point', () => {
  it('forgets a bounce that never was, as the ball had been hit before it', () => {
    const tape = new Tape();
    const events: [number, GameEvent][] = [[1.05, bounce(8)], [1.2, { type: 'hit', slot: 0, quality: 'good', label: '', hard: true, pos: v3(0, 1, 6) }], [1.8, bounce(-8)], [2.1, bounce(-11)]];
    for (let t = 0; t < 2.5; t += STEP) {
      tape.watch(at(t));
      for (const [when, e] of events) if (t - STEP < when && when <= t) tape.hear(e);
    }
    const r: ReplayView = { clock: 0.5, hit: { slot: 0, clock: 1, pos: v3(0, 1, 6) }, down: { clock: 1.75, pos: v3(0, 0, -8) } };
    const heard = tape.cut(r, how)!.between(0, 3);
    expect(heard.map(({ clock, e }) => [e.type === 'fx' ? e.pos!.z : e.type, +clock.toFixed(1)])).toEqual([['hit', 1], [-8, 1.8], [-11, 2.1]]);
  });

  it('keeps little while nobody serves', () => {
    const tape = new Tape();
    for (let t = 0; t < 60; t += STEP) tape.watch(at(t));
    expect(tape['seen'].length).toBeLessThan(2 / STEP);
  });
});
