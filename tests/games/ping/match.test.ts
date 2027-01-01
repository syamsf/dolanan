import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { GameEvent } from '../../../src/core/game.ts';
import { timeOf } from '../../../src/core/render/person/athlete.ts';
import { blendPing } from '../../../src/games/ping/blend.ts';
import { PingMatch, type PingView } from '../../../src/games/ping/match.ts';
import { CLIPS } from '../../../src/games/ping/moves.ts';
import { along, bounces, pathOf, TABLE } from '../../../src/games/ping/path.ts';
import { createPingScene } from '../../../src/games/ping/render/scene.ts';
import { BAT, STROKES } from '../../../src/games/ping/render/strokes.ts';
import { v3 } from '../../../src/core/vec.ts';
import { flick, play, see, setup } from './play.ts';

const FPS = 60;
function until(m: PingMatch, is: (v: PingView) => boolean, each: (v: PingView) => void = () => {}): GameEvent[] {
  const all: GameEvent[] = [];
  for (let i = 0; i < 90 * FPS; i++) {
    if (is(see(m))) return all;
    each(see(m));
    all.push(...m.step(1 / FPS));
  }
  throw new Error('never');
}
const labels = (e: readonly GameEvent[], slot: number): string[] => e.flatMap((q) => (q.type === 'hit' && q.slot === slot ? [q.label] : []));

describe('the way of the ball', () => {
  it('bounces on the other half of the table, whatever the spin, and a serve on one\u2019s own first', () => {
    for (const spin of ['top', 'back', 'side', 'flat'] as const) for (const x of [-0.6, 0, 0.6]) for (const serve of [false, true]) {
      const p = pathOf(v3(0.3, 1, 1.7), -1, { spin, x, serve, pace: 1 });
      const at = bounces(p).map((t) => along(p, t));
      expect(at).toHaveLength(serve ? 2 : 1);
      if (serve) expect(at[0]!.z).toBeGreaterThan(0);
      const on = at.at(-1)!;
      expect(-on.z).toBeGreaterThan(0);
      expect(-on.z).toBeLessThan(TABLE.half);
      expect(Math.abs(on.x)).toBeLessThan(TABLE.wide);
      for (let t = 0; t < p.sec; t += 0.01) { const q = along(p, t); if (Math.abs(q.z) < 0.03) expect(q.y, `${spin} over the net`).toBeGreaterThan(TABLE.high + 0.15); }
    }
  });
  it('is slow and floats with backspin, quick and low with topspin', () => {
    const sec = (spin: 'top' | 'back'): number => pathOf(v3(0, 1, 1.7), -1, { spin, x: 0, pace: 1 }).sec;
    expect(sec('back')).toBeGreaterThan(sec('top') * 1.3);
  });
});

describe('table tennis', () => {
  it('is played to its end by two computers, the same way for the same seed', () => {
    const run = (seed: number): string => { const { m, sec } = play(setup({ controllers: {}, seed }), { off: 0, wrong: 0, slots: [] }); return `${m.view.winner} ${m.view.resultLabel} ${sec.toFixed(2)}`; };
    for (const seed of [1, 2, 3]) { expect(run(seed)).toBe(run(seed)); expect(run(seed)).toMatch(/^[01] (7\u2013[0-6]|[0-6]\u20137) /); }
  });

  /** The first ball that comes to `slot`, once it may be answered. */
  const first = (slot: number, spin: string, act: (m: PingMatch, inSec: number) => boolean): { e: GameEvent[]; v: PingView } => {
    for (let seed = 1; seed < 60; seed++) {
      const m = new PingMatch(setup({ controllers: { 0: 'human', 2: 'human' }, seed }));
      let done = false;
      const e = until(m, (v) => v.phase === 'point' || (done && v.phase === 'rally' && v.by === (slot ? 1 : 0)), (v) => {
        const r = v.rings[0];
        if (!r || done) return;
        if (v.phase === 'serve') { if (v.since > 0.8) m.input(r.slot, flick(0, spin === 'back' ? -1 : 1)); } else if (r.slot !== slot) { if (r.in <= 0) m.input(r.slot, flick(0, spin === 'back' ? -1 : 1)); } else if (v.spin === spin) done = act(m, r.in);
        else if (r.in <= 0) m.input(r.slot, flick(0, 1));
      });
      if (done) return { e, v: see(m) };
    }
    throw new Error('never');
  };

  it('wants no chop against backspin or topspin, and takes a swing to the side against either', () => {
    const now = (slot: number, x: number, y: number) => (m: PingMatch, i: number): boolean => { if (i > -0.07) return false; m.input(slot, flick(x, y)); return true; }; // good, not perfect
    expect(labels(first(0, 'back', now(0, 0, -1)).e, 0).at(-1)).toBe('Backspin: brush up');
    expect(labels(first(0, 'back', now(0, 1, 0)).e, 0).at(-1)).toBe(''); // until 2027 that popped up too: nobody who was new got one of them back
    expect(labels(first(0, 'top', now(0, 0, -1)).e, 0).at(-1)).toBe('Topspin: it popped up');
    expect(first(0, 'back', now(0, 0, 1)).v.spin).toBe('top');
  });

  it('sends the ball where its player swings to, from either end', () => {
    for (const slot of [0, 2]) for (const x of [-1, 1]) {
      const { v } = first(slot, 'top', (m, i) => { if (i > 0.02) return false; m.input(slot, flick(x, 0)); return true; });
      expect(v.spin).toBe('side');
      const m = v.meets[slot ? 0 : 1]!;
      expect(Math.sign(m.x), `${slot} ${x}`).toBe(slot ? -x : x);
    }
  });

  it('loses a point for whoever never swings, and waits for a person to serve', () => {
    const m = new PingMatch(setup());
    for (let i = 0; i < 5 * FPS; i++) m.step(1 / FPS);
    expect(m.view.serveWaitSlot).toBe(0);
    m.input(0, flick(0, 1));
    until(m, (v) => v.phase === 'point', (v) => { if (v.phase === 'serve') m.input(0, flick(0, 1)); });
    expect(see(m).points.reduce((a, b) => a + b)).toBe(1);
  });

  it('goes on with the computer in a seat that is left, and shows nothing a friend\u2019s screen could not be sent', () => {
    const m = new PingMatch(setup({ seed: 2 }));
    until(m, (v) => v.phase === 'rally', () => m.input(0, flick(0, 1)));
    m.setController(0, 'ai');
    until(m, (v) => v.points[0] + v.points[1] >= 2);
    expect(JSON.parse(JSON.stringify(m.view.scene))).toEqual(m.view.scene);
    m.setController(0, 'human');
    until(m, () => m.view.serveWaitSlot === 0);
  });

  it('is harder on each level', () => {
    const won = (['easy', 'normal', 'hard'] as const).map((difficulty) => Array.from({ length: 24 }, (_, i) => play(setup({ difficulty, seed: i + 1 }), { off: 0.08, wrong: 0.6, wild: 0.45 }).m.view.winner === 0 ? 1 : 0).reduce((a: number, b) => a + b, 0) / 24);
    expect(won[0]).toBeGreaterThan(0.6);
    expect(won[2]).toBeLessThan(0.6);
    expect(won[0]! - won[2]!).toBeGreaterThan(0.3);
  }, 60_000);
});

describe('its picture', () => {
  it('has a movement for each name, that takes as long as the match thinks', () => {
    for (const [name, c] of Object.entries(CLIPS)) expect({ from: timeOf(STROKES[name]!).from, to: timeOf(STROKES[name]!).to }, name).toEqual({ from: c.from, to: c.to });
  });

  it('has the bat on the ball when it is hit', () => {
    const m = new PingMatch(setup({ controllers: {}, seed: 5 }));
    const scene = createPingScene();
    let [was, n] = [0, 0];
    for (let i = 0; i < 40 * FPS; i++) {
      m.step(1 / FPS);
      const v = see(m);
      scene.update(v, 1 / FPS);
      scene.root.updateMatrixWorld(true);
      if (v.phase === 'rally' && v.hit !== was && v.hit > 1) {
        n++;
        expect(scene.athletes[v.by]!.tool.localToWorld(new Vector3(0, BAT, 0)).distanceTo(new Vector3(v.ball.x, v.ball.y, v.ball.z)), v.bodies[v.by].clip ?? '').toBeLessThan(0.25);
      }
      was = v.hit;
    }
    expect(n).toBeGreaterThan(10);
  });

  it('shows a player through their own, and only to them', () => {
    const m = new PingMatch(setup());
    const scene = createPingScene();
    scene.update(m.view.scene, 1 / FPS);
    const [near, far] = ([0, 1] as const).map((side) => scene.camera(m.view.scene, 1 / FPS, { side, camera: 'solo' }));
    expect([Math.sign(near!.pos.z), Math.sign(far!.pos.z)]).toEqual([1, -1]);
  });

  it('is blended along one flight, and not across a hit', () => {
    const m = new PingMatch(setup({ controllers: {} }));
    until(m, (v) => v.phase === 'rally');
    const a = structuredClone(see(m));
    m.step(0.05);
    const b = structuredClone(see(m));
    expect(blendPing(a, b, 0.5).ball.z).toBeCloseTo((a.ball.z + b.ball.z) / 2, 6);
    expect(blendPing(a, { ...b, hit: 99 }, 0.5).ball).toEqual(a.ball);
  });
});

it('sends no ball out that was met in time, however far to the side it was swung', () => { // until 2027 one in eight did, and six of seven points were lost by it
  for (let seed = 1; seed <= 12; seed++) {
    const { events } = play(setup({ seed }), { off: 0.05, wrong: 1 });
    const own = events.flatMap((e) => (e.type === 'moved' && e.move.slot === 0 ? [e.move] : []));
    own.forEach((m, i) => { if (m.what === 'end' && m.came === 'out') expect(own[i - 1]!.came).toBe('missed'); });
    expect(own.filter((m) => m.came === 'missed' && Math.abs(m.late ?? 0) < 0.2)).toEqual([]);
  }
});
