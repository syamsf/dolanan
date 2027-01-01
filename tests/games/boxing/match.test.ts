import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { GameEvent, PlayerInput } from '../../../src/core/game.ts';
import { timeOf } from '../../../src/core/render/person/athlete.ts';
import { blendBoxing } from '../../../src/games/boxing/blend.ts';
import { BoxMatch, punchOf, type BoxView } from '../../../src/games/boxing/match.ts';
import { createBoxScene } from '../../../src/games/boxing/render/scene.ts';
import { STROKES } from '../../../src/games/boxing/render/strokes.ts';
import { CLINCH, CLIPS } from '../../../src/games/boxing/rules.ts';
import { boxing } from '../../../src/games/boxing/index.ts';
import { flick, hold, play, push, see, setup } from './play.ts';

const FPS = 60;
const TWO = setup({ controllers: { 0: 'human', 2: 'human' } });
function until(m: BoxMatch, is: (v: BoxView) => boolean, each: (v: BoxView) => void = () => {}): GameEvent[] {
  const all: GameEvent[] = [];
  for (let i = 0; i < 200 * FPS; i++) {
    if (is(see(m))) return all;
    each(see(m));
    all.push(...m.step(1 / FPS));
  }
  throw new Error('never');
}
const fight = (cfg = TWO): BoxMatch => { const m = new BoxMatch(cfg); until(m, (v) => v.phase === 'fight'); return m; };
const go = (m: BoxMatch, sec: number): GameEvent[] => { const all: GameEvent[] = []; for (let t = 0; t < sec; t += 1 / FPS) all.push(...m.step(1 / FPS)); return all; };

it('makes a punch of every move', () => {
  const of = (x: number, y: number): unknown => punchOf({ way: Math.abs(x) > Math.abs(y) ? (x > 0 ? 'right' : 'left') : y > 0 ? 'up' : 'down', x, y, power: 1, ageSec: 0 });
  expect([of(-1, 0), of(1, 0), of(0, 1), of(0, -1)]).toEqual([['hook', 'R'], ['hook', 'L'], ['upper'], ['body']]);
  expect(punchOf({ way: 'up', x: 0, y: 0, power: 1, ageSec: 0, push: true })).toEqual(['straight']);
});

describe('two people', () => {
  /** What `slot` loses to a punch of the other one while they do that. */
  const loses = (punch: PlayerInput, slot: 0 | 2, does: PlayerInput): number => {
    const m = fight();
    m.input(slot, does);
    go(m, 0.3);
    m.input(slot ? 0 : 2, punch);
    go(m, 0.6);
    return 100 - see(m).boxers[slot ? 1 : 0].life;
  };
  it('hit each other, the same from both corners', () => {
    for (const p of [push, flick(1, 0), flick(0, 1), flick(0, -1)]) {
      expect(loses(p, 0, hold(0))).toBeGreaterThan(3);
      expect(loses(p, 0, hold(0))).toBeCloseTo(loses(p, 2, hold(0)), 6);
    }
  });
  it('are safe behind a guard but for the body, and safe when they lean away from the glove', () => {
    for (const slot of [0, 2] as const) {
      expect(loses(push, slot, hold(0, 1))).toBeLessThan(2);
      expect(loses(flick(0, -1), slot, hold(0, 1))).toBeGreaterThan(3);
      expect(loses(push, slot, hold(1))).toBe(0);
      // To the left is a hook of the right hand: it comes at the other one's left, and only leaning to their right helps.
      expect(loses(flick(-1, 0), slot, hold(1))).toBe(0);
      expect(loses(flick(-1, 0), slot, hold(-1))).toBeGreaterThan(3);
    }
  });
  it('stand open for a moment after a punch that went past, and are hit harder then', () => {
    const m = fight();
    m.input(0, hold(1));
    go(m, 0.3);
    m.input(2, push);
    go(m, 0.35);
    expect(see(m).boxers[1].open).toBeGreaterThan(0.3);
    m.input(0, push);
    const e = go(m, 0.5);
    expect(e.some((q) => q.type === 'hit' && q.label === 'Counter!')).toBe(true);
  });
  it('lean and guard by how the phone is held, and not while it swings', () => {
    const m = fight();
    const blade = (x: number, y: number, z: number, speed = 0): PlayerInput => ({ kind: 'blade', way: { x, y, z }, spin: { x: 0, y: 0, z: 0 }, speed, sweep: null, aimed: true, ageSec: 0 });
    const now = (): [number, string] => { go(m, 0.4); const b = see(m).boxers[0]; return [Math.round(b.lean), b.cover]; };
    m.input(0, blade(0, 0.3, -0.95));
    expect(now()).toEqual([0, 'none']);
    m.input(0, blade(0.05, 0.98, -0.1));
    expect(now()).toEqual([0, 'high']);
    m.input(0, blade(0.7, 0.6, -0.4));
    expect(now()).toEqual([1, 'none']);
    m.input(0, blade(-0.9, 0.2, 0, 600));
    expect(now()).toEqual([1, 'none']);
  });
});

describe('a match', () => {
  it('is boxed to its end by two computers, the same way for the same seed', () => {
    const run = (seed: number): string => { const { m, sec } = play(setup({ controllers: {}, seed }), { sees: 0, reads: 0, rate: 0 }); return `${m.view.winner} ${sec.toFixed(2)}`; };
    for (const seed of [1, 2, 3, 4]) { expect(run(seed)).toBe(run(seed)); expect(run(seed)).toMatch(/^[01] /); }
  });
  it('counts someone who falls, lets them up once, and is over the second time', () => {
    const m = fight();
    const fell = (): GameEvent[] => until(m, (v) => v.phase === 'down', (v) => { if (v.phase === 'fight' && !v.boxers[0].punch) m.input(0, v.boxers[0].breath > 25 ? push : hold(0)); });
    fell();
    const e = until(m, (v) => v.phase === 'fight');
    expect(e.flatMap((q) => (q.type === 'toast' ? [q.text] : []))).toContain('3');
    expect(see(m).boxers[1].life).toBeGreaterThan(40);
    fell();
    expect(until(m, (v) => v.phase === 'over').some((q) => q.type === 'match' && q.team === 0)).toBe(true);
    expect(m.view.winner).toBe(0);
  });
  it('is won on points when the time is up', () => {
    const m = fight({ ...TWO, length: 1 });
    m.input(2, push);
    until(m, (v) => v.phase === 'over');
    expect(m.view.winner).toBe(1);
  });
  it('goes on with the computer for whoever leaves', () => {
    const m = fight();
    m.setController(2, 'ai');
    expect(until(m, (v) => v.boxers[1].punch !== null).length).toBeGreaterThan(0);
  });
  it('shows nothing a friend\u2019s screen could not be sent', () => {
    const { m } = play(setup({ length: 1 }), { sees: 0.5, reads: 0.5, rate: 2 });
    expect(JSON.parse(JSON.stringify(m.view.scene))).toEqual(m.view.scene);
  });
  it('is harder on each level', () => {
    const won = (['easy', 'normal', 'hard'] as const).map((difficulty) => Array.from({ length: 24 }, (_, i) => play(setup({ difficulty, seed: i + 1 }), { sees: 0.45, reads: 0.5, rate: 2.1 }).m.view.winner === 0 ? 1 : 0).reduce((a: number, b) => a + b, 0) / 24);
    expect(won[0]).toBeGreaterThan(0.7);
    expect(won[2]).toBeLessThan(0.6);
    expect(won[0]! - won[2]!).toBeGreaterThan(0.3);
  }, 60_000);
});

describe('its picture', () => {
  it('has a movement for each punch, that takes as long as the match thinks', () => {
    for (const [name, c] of Object.entries(CLIPS)) expect({ from: timeOf(STROKES[name]!).from, to: timeOf(STROKES[name]!).to }, name).toEqual({ from: c.from, to: c.to });
  });
  it('has the glove at the other one when it lands', () => {
    for (const p of [push, flick(-1, 0), flick(0, 1), flick(0, -1)]) {
      const m = fight();
      const scene = createBoxScene();
      let near = 9;
      for (let i = 0; i < 40; i++) {
        if (i === 10) m.input(0, p);
        m.step(1 / FPS);
        const v = see(m);
        scene.update(v, 1 / FPS);
        scene.root.updateMatrixWorld(true);
        const q = v.boxers[0].punch;
        if (!q || Math.abs(q.t) > 0.03) continue;
        const [a, b] = scene.athletes;
        const hand = a!.person.group.localToWorld(a!.mover.grip(q.hand));
        const head = b!.person.bones.head.getWorldPosition(new Vector3());
        near = Math.min(near, Math.hypot(hand.x - head.x, hand.z - head.z));
      }
      expect(near).toBeLessThan(0.45);
    }
  });
  it('has whoever falls lie on the floor, and stand again after the count', () => {
    const m = fight();
    const scene = createBoxScene();
    const high = (): number => { scene.root.updateMatrixWorld(true); return scene.athletes[1]!.person.bones.head.getWorldPosition(new Vector3()).y; };
    const on = (is: (v: BoxView) => boolean): void => { until(m, is, (v) => { scene.update(v, 1 / FPS); if (v.phase === 'fight' && !v.boxers[0].punch) m.input(0, v.boxers[0].breath > 25 ? push : hold(0)); }); };
    on((v) => v.phase === 'down' && v.since > 1);
    expect(high()).toBeLessThan(0.7);
    on((v) => v.phase === 'fight');
    expect(high()).toBeGreaterThan(1.2);
  });
  it('is blended between two moments, but not from one punch into another', () => {
    const m = fight();
    m.input(0, push);
    go(m, 0.05);
    const a = structuredClone(see(m));
    go(m, 0.05);
    const b = structuredClone(see(m));
    expect(blendBoxing(a, b, 0.5).boxers[0].punch!.t).toBeCloseTo((a.boxers[0].punch!.t + b.boxers[0].punch!.t) / 2, 6);
    expect(blendBoxing(a, { ...b, boxers: [{ ...b.boxers[0], punch: { ...b.boxers[0].punch!, kind: 'hook' } }, b.boxers[1]] }, 0.5).boxers[0].punch!.t).toBe(a.boxers[0].punch!.t);
  });
});

describe('a clinch', () => {
  const press = { kind: 'choose', what: 'clinch' } as const;
  it('gives breath back, and nobody is hit while it lasts; then one has to wait for the next', () => {
    const m = new BoxMatch(setup({ difficulty: 'hard' }));
    for (let i = 0; i < 60 * 3; i++) m.step(1 / 60);
    m.two[0].breath = 5;
    m.input(0, press);
    m.step(1 / 60);
    expect(see(m).clinch).toBe(true);
    const life = see(m).boxers.map((b) => b.life);
    for (let i = 0; i < 60 * CLINCH.sec - 3; i++) { m.input(0, push); m.step(1 / 60); }
    expect(see(m).boxers.map((b) => b.life)).toEqual(life);
    expect(see(m).boxers[0].breath).toBeGreaterThan(45);
    for (let i = 0; i < 20; i++) m.step(1 / 60);
    expect(see(m).clinch).toBe(false);
    m.input(0, press);
    m.step(1 / 60);
    expect(see(m).clinch).toBe(false);
    expect(m.view.pads!.get(0)!.buttons![1]!.text[0]).toBe('Clinch: wait');
  });
});
it('takes a swing down for the stomach, and a slow one too', () => {
  expect(boxing.moves!.quick).toBeLessThan(300); // until 2027 it took 400 deg/s, and most punches of whoever was new were none
});

describe('the stomach', () => {
  const kinds = (i: PlayerInput): string[] => {
    const m = new BoxMatch(setup());
    for (let k = 0; k < 60 * 2.5; k++) m.step(1 / 60);
    m.input(0, i);
    const all: string[] = [];
    for (let k = 0; k < 40; k++) for (const e of m.step(1 / 60)) if (e.type === 'moved' && e.move.slot === 0 && ['straight', 'body'].includes(e.move.what)) all.push(e.move.what);
    return all;
  };
  it('is hit by a push that goes down, by the button, and by a swing down; a level push is a jab', () => {
    expect(kinds({ kind: 'stab', strength: 0.7, dip: 18 })).toEqual(['body']);
    expect(kinds({ kind: 'choose', what: 'body' })).toEqual(['body']);
    expect(kinds(flick(0, -1))).toEqual(['body']);
    for (const dip of [undefined, 0, 5, -25]) expect(kinds({ kind: 'stab', strength: 0.7, ...(dip === undefined ? {} : { dip }) }), String(dip)).toEqual(['straight']);
  });
});
