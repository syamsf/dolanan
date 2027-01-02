import { beforeAll, describe, expect, it } from 'vitest';
import type { GameEvent, PlayerInput } from '../../../src/core/game.ts';
import { halvesFor } from '../../../src/core/callouts.ts';
import { blendBoxing } from '../../../src/games/boxing/blend.ts';
import { BoxMatch, punchOf, type BoxView } from '../../../src/games/boxing/match.ts';
import { createBoxScene } from '../../../src/games/boxing/render/scene.ts';
import { loadPhysics } from '../../../src/games/boxing/render/ragdoll.ts';
import { boxing } from '../../../src/games/boxing/index.ts';
import { flick, hold, play, push, see, setup, shove } from './play.ts';

const FPS = 60;
/** With the habits of the matches of 2027-01-01. */
const USUAL = { sees: 0.45, reads: 0.7, rate: 0.62, rash: true as const };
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

describe('what a hand does', () => {
  const kinds = (i: PlayerInput, held: PlayerInput[] = []): string[] => {
    const m = fight(setup());
    for (const h of held) m.input(0, h);
    go(m, 0.2);
    m.input(0, i);
    return go(m, 0.6).flatMap((e) => (e.type === 'moved' && e.move.slot === 0 && ['straight', 'hook', 'upper', 'body'].includes(e.move.what) ? [e.move.what] : []));
  };
  it('hits the stomach with a push that goes down and with a swing down; a level push is a straight', () => {
    expect(kinds(shove(0.7, 18))).toEqual(['body']);
    expect(kinds(flick(0, -1))).toEqual(['body']);
    for (const dip of [undefined, 0, 5, -25]) expect(kinds(shove(0.7, dip)), String(dip)).toEqual(['straight']);
  });
  it('ducks while the thumb holds the button, and every punch is a low one then', () => {
    expect(kinds(push, [{ kind: 'choose', what: 'duck:down' }])).toEqual(['body']);
    expect(kinds(push, [{ kind: 'choose', what: 'duck:down' }, { kind: 'choose', what: 'duck:up' }])).toEqual(['straight']);
    const m = fight(setup());
    m.input(0, { kind: 'choose', what: 'duck:down' });
    go(m, 0.3);
    expect(see(m).boxers[0].duck).toBeGreaterThan(0.9);
    expect(m.view.pads!.get(0)!.buttons!.map((b) => [b.id, b.hold])).toEqual([['duck', true]]);
  });
  it('slips by how the phone is tilted, takes the glove along, and says nothing of it while it swings', () => {
    const m = fight();
    const blade = (x: number, y: number, z: number, speed = 0): PlayerInput => ({ kind: 'blade', way: { x, y, z }, spin: { x: 0, y: 0, z: 0 }, speed, sweep: null, aimed: true, ageSec: 0 });
    const now = (): [number, number] => { go(m, 0.3); const b = see(m).boxers[0]; return [Math.round(b.slip), Math.round(b.hand.x)]; };
    m.input(0, blade(0, 0.3, -0.95));
    expect(now()).toEqual([0, 0]);
    m.input(0, blade(0.7, 0.6, -0.4));
    expect(now()).toEqual([1, 1]);
    m.input(0, blade(-0.9, 0.2, 0, 600));
    expect(now()).toEqual([1, 1]);
  });
  it('hurts more when it is quicker', () => {
    const hurt = (strength: number): number => { const m = fight(); m.input(0, flick(0, 1, strength)); return go(m, 0.7).flatMap((e) => (e.type === 'moved' && e.move.slot === 0 ? [e.move.more!.power!] : []))[0]!; };
    expect(hurt(0.55)).toBeGreaterThan(hurt(0.15) * 2);
  });
});

describe('two people', () => {
  /** What `slot` loses to a hard punch of the other one while they do that, 0..1. */
  const loses = (punch: PlayerInput, slot: 0 | 2, does: PlayerInput): number => {
    const m = fight();
    go(m, 0.3);
    m.input(slot, does);
    go(m, 0.25);
    m.input(slot ? 0 : 2, punch);
    go(m, 0.7);
    return 1 - see(m).boxers[slot ? 1 : 0].life;
  };
  const HARD = [shove(0.95), flick(1, 0, 0.6), flick(0, 1, 0.6), flick(0, -1, 0.6)];
  it('hit each other, the same from both corners', () => {
    for (const p of HARD) { expect(loses(p, 0, hold(0))).toBeGreaterThan(0.02); expect(loses(p, 0, hold(0))).toBeCloseTo(loses(p, 2, hold(0)), 6); }
  });
  it('are safe from a soft one without doing anything, and from a hard one that they slip', () => {
    for (const slot of [0, 2] as const) {
      expect(loses(shove(0.3), slot, hold(0))).toBeLessThan(0.01);
      expect(loses(HARD[0]!, slot, hold(1))).toBe(0);
      // To the left is a hook of the right hand: it comes at the other one's left, and only leaning to their right helps.
      expect(loses(flick(-1, 0, 0.6), slot, hold(1))).toBe(0);
      expect(loses(flick(-1, 0, 0.6), slot, hold(-1))).toBeGreaterThan(0.02);
    }
  });
  it('stand open for a moment after a punch that went past, and are hit harder then', () => {
    const m = fight();
    m.input(0, hold(1));
    go(m, 0.2);
    m.input(2, push);
    go(m, 0.6);
    expect(see(m).boxers[1].open).toBeGreaterThan(0.3);
    expect(see(m).opens[0]).toBe('now');
    m.input(0, push);
    expect(go(m, 0.9).some((q) => q.type === 'hit' && q.label === 'Counter!')).toBe(true);
  });
  it('do not see on the screen where the other one is open, as both look at it', () => {
    expect(see(fight()).opens).toEqual([null, null]);
  });
});

describe('what two people read', () => {
  type Said = Extract<GameEvent, { type: 'toast' }>;
  const said = (e: GameEvent[]): Said[] => e.flatMap((x) => (x.type === 'toast' ? [x] : []));
  /** What the half of `i` shows of it. */
  const reads = (e: GameEvent[], i: 0 | 1): string[] => said(e).flatMap((t) => { const all = halvesFor({ ...t, team: t.team ?? null }, [{ side: 0, camera: 'half' }, { side: 1, camera: 'half' }]); const x = all ? all[i]! : t.text; return x ? [x] : []; });
  it('is each their own: who lies there is told to punch, and the other one is not', () => {
    for (const i of [0, 1] as const) {
      const m = fight(), j = (1 - i) as 0 | 1;
      Object.assign(m.bout.two[i], { state: 'stagger', since: 0 });
      m.input(j * 2, flick(1, 0, 0.9));
      const e = go(m, 4.5);
      expect(reads(e, i)).toContain('Punch, punch to get up!');
      expect(reads(e, i)).toContain('1: punch!');
      expect(reads(e, j)).toEqual(expect.arrayContaining(['Down!', '1']));
      expect(reads(e, j).join()).not.toMatch(/punch/i);
    }
  });
  it('is no promise to get up after the third fall', () => {
    const m = fight();
    Object.assign(m.bout.two[1], { state: 'stagger', since: 0, downs: 2 });
    m.input(0, flick(1, 0, 0.9));
    expect(reads(go(m, 4.5), 1).join()).not.toMatch(/punch/i);
  });
  it('is advice for whoever was hit, in their half', () => {
    const m = fight();
    m.input(0, shove(0.95));
    const e = go(m, 0.9);
    expect(reads(e, 1)).toContain('Too hard to guard: dodge!');
    expect(reads(e, 0)).toEqual([]);
    go(m, 1);
    m.input(2, hold(0, 1));
    go(m, 0.3);
    m.input(0, flick(0, 1, 0.9));
    expect(reads(go(m, 0.9), 1)).toContain('That came from below: lean aside!');
  });
});

describe('whoever sees it late', () => {
  const lands = (late: number): number => { const m = fight(); m.setReach(2, { delay: late, transit: 0.15, waits: true, stands: false }); m.input(0, flick(1, 0, 0.9)); for (let i = 1; i < 200; i++) if (m.step(1 / FPS).some((e) => e.type === 'fx' && e.name === 'blow')) return i / FPS; return 9; };
  it('has so much longer to dodge, and no more than some', () => {
    expect(lands(0.2) - lands(0)).toBeCloseTo(0.2, 1);
    expect(lands(3) - lands(0)).toBeLessThan(0.4);
  });
  it('is not helped when they punch themselves', () => {
    const at = (late: number): number => { const m = fight(); m.setReach(2, { delay: late, transit: 0.15, waits: true, stands: false }); m.input(2, flick(1, 0, 0.9)); for (let i = 1; i < 200; i++) if (m.step(1 / FPS).some((e) => e.type === 'fx' && e.name === 'blow')) return i; return 999; };
    expect(at(0.3)).toBe(at(0));
  });
});

describe('a match', () => {
  it('is boxed to its end by two computers, the same way for the same seed', () => {
    const run = (seed: number): string => { const { m, sec } = play(setup({ controllers: {}, seed }), { sees: 0, reads: 0, rate: 0 }); return `${m.view.winner} ${sec.toFixed(2)}`; };
    for (const seed of [1, 2, 3, 4]) { expect(run(seed)).toBe(run(seed)); expect(run(seed)).toMatch(/^[01] /); }
  });
  it('counts someone who falls, lets them up twice, and is over the third time', () => {
    const m = fight(setup());
    const fell = (): GameEvent[] => { Object.assign(m.bout.two[1], { state: 'stagger', since: 0 }); m.input(0, flick(1, 0, 0.6)); return until(m, (v) => v.phase === 'down'); };
    for (const n of [1, 2]) {
      fell();
      const e = until(m, (v) => v.phase === 'fight');
      expect(e.flatMap((q) => (q.type === 'toast' ? [q.text] : []))).toContain('3');
      expect(see(m).boxers[1]).toMatchObject({ downs: n, state: 'up' });
      expect(see(m).boxers[1].life).toBeGreaterThan(0.3);
      go(m, 0.5);
    }
    fell();
    expect(until(m, (v) => v.phase === 'over').some((q) => q.type === 'match' && q.team === 0)).toBe(true);
    expect(m.view.winner).toBe(0);
  });
  it('asks whoever lies there to punch, and lets them up for it', () => {
    const m = fight(setup());
    m.bout.two[0].hp = 0.1;
    until(m, (v) => v.phase === 'down');
    expect(m.view.hows!.get(0)![0]).toMatch(/punch/i);
    for (let i = 0; i < 12 && see(m).boxers[0].state === 'down'; i++) { go(m, 0.5); m.input(0, push); }
    expect(see(m).boxers[0].state).toBe('rise');
    until(m, (v) => v.phase === 'fight');
  });
  it('lets them up for shaking the phone too, as few punches count as whole ones from the floor', () => {
    const m = fight(setup()), blade = (speed: number): PlayerInput => ({ kind: 'blade', way: { x: 0, y: 0.3, z: -0.95 }, spin: { x: 0, y: 0, z: 0 }, speed, sweep: null, aimed: true, ageSec: 0 });
    m.bout.two[0].hp = 0.1;
    until(m, (v) => v.phase === 'down');
    const all: GameEvent[] = [];
    for (let i = 0; i < 400 && see(m).boxers[0].state === 'down'; i++) { m.input(0, blade(i % 30 < 15 ? 420 : 60)); all.push(...m.step(1 / FPS)); }
    expect(see(m).boxers[0].state).toBe('rise');
    expect(all.flatMap((e) => (e.type === 'moved' ? [[e.move.what, e.move.came]] : []))).toEqual([['rise', 'good']]);
  });
  it('is won on points when the time is up', () => {
    const m = fight({ ...TWO, length: 1 });
    m.input(2, shove(0.95));
    until(m, (v) => v.phase === 'over');
    expect(m.view.winner).toBe(1);
  });
  it('lets go in a pause of what was held', () => {
    const m = fight(setup());
    m.input(0, { kind: 'keys', x: 1, y: 0, pull: false });
    go(m, 0.3);
    expect(see(m).boxers[0].load!.k).toBeGreaterThan(0.4);
    m.setPaused(true);
    m.input(0, { kind: 'keys', x: 0, y: 0, pull: false });
    m.setPaused(false);
    go(m, 0.1);
    expect(see(m).boxers[0].load).toBeNull();
  });
  it('goes on with the computer for whoever leaves', () => {
    const m = fight();
    m.setController(2, 'ai');
    expect(until(m, (v) => v.boxers[1].punch !== null).length).toBeGreaterThan(0);
  });
  it('shows nothing a friend\u2019s screen could not be sent', () => {
    const { m } = play(setup({ length: 1 }), { sees: 0.5, reads: 0.5, rate: 1 });
    expect(JSON.parse(JSON.stringify(m.view.scene))).toEqual(m.view.scene);
  });
  it('is harder on each level', () => {
    const won = (['easy', 'normal', 'hard'] as const).map((difficulty) => Array.from({ length: 24 }, (_, i) => play(setup({ difficulty, seed: i + 1 }), USUAL).m.view.winner === 0 ? 1 : 0).reduce((a: number, b) => a + b, 0) / 24);
    expect(won[0]).toBeGreaterThan(0.7);
    expect(won[2]).toBeLessThan(0.6);
    expect(won[0]! - won[2]!).toBeGreaterThan(0.3);
  }, 60_000);
});

describe('its picture', () => {
  beforeAll(loadPhysics);
  it('has the glove at the other one when it lands', () => {
    for (const p of [shove(0.95), flick(-1, 0, 0.6), flick(0, 1, 0.6), flick(0, -1, 0.6)]) {
      const m = fight();
      const scene = createBoxScene();
      let near = 9;
      for (let i = 0; i < 70; i++) {
        if (i === 10) m.input(0, p);
        m.step(1 / FPS);
        const v = see(m);
        scene.update(v, 1 / FPS);
        scene.root.updateMatrixWorld(true);
        const q = v.boxers[0].punch;
        if (!q || Math.abs(q.t) > 0.03) continue;
        const hand = scene.men[0].glove(q.hand), head = scene.men[1].head;
        near = Math.min(near, Math.hypot(hand.x - head.x, hand.z - head.z));
      }
      expect(near).toBeLessThan(0.35);
    }
  });
  it('has whoever falls lie on the floor, and stand again after the count', () => {
    const m = fight(setup());
    const scene = createBoxScene();
    const high = (): number => { return scene.men[1].head.y; };
    const on = (is: (v: BoxView) => boolean): void => { until(m, is, (v) => scene.update(v, 1 / FPS)); };
    Object.assign(m.bout.two[1], { state: 'stagger', since: 0 });
    m.input(0, flick(1, 0, 0.6));
    on((v) => v.phase === 'down' && v.since > 1);
    expect(high()).toBeLessThan(0.7);
    on((v) => v.phase === 'fight');
    expect(high()).toBeGreaterThan(1.2);
    for (let i = 0; i < 2 * FPS; i++) { m.step(1 / FPS); scene.update(see(m), 1 / FPS); }
    const [at, b] = [scene.men[1].group.position, see(m).boxers[1]];
    expect(Math.hypot(at.x - b.x, at.z - b.z)).toBeLessThan(0.02); // back where the match has them
  });
  it('shows someone who lay there already when it began, and survives a cut meanwhile', () => {
    const m = fight(setup());
    m.bout.two[0].hp = 0.1;
    until(m, (v) => v.phase === 'down' && v.since > 1);
    const scene = createBoxScene(), lies = (): void => { for (let i = 0; i < 90; i++) scene.update(see(m), 1 / FPS); expect(scene.men[0].head.y).toBeLessThan(0.7); };
    lies();
    scene.cut();
    lies();
  });
  it('has whoever falls in a corner lie inside the ring, clear of the post', () => {
    for (const kind of ['straight', 'hook', 'upper', 'body'] as const) for (const [x, z] of [[2.3, 2.3], [-2.4, 2]] as const) {
      const m = fight(setup()), scene = createBoxScene(), [me, foe] = m.bout.two, l = Math.hypot(x, z);
      Object.assign(me, { x, z, hp: 0.1, turn: Math.atan2(x, z) });
      Object.assign(foe, { x: x * (1 - 1.3 / l), z: z * (1 - 1.3 / l), turn: Math.atan2(-x, -z) });
      m.bout.throws(1, { kind, hand: 'R', wind: 0.2, heavy: true }, 0.95);
      for (let i = 0; i < 3 * FPS; i++) { m.step(1 / FPS); scene.update(see(m), 1 / FPS); }
      expect(see(m).boxers[0].state).toBe('down');
      for (const p of [scene.men[0].head, scene.men[0].bone('pelvis')]) { expect(Math.max(Math.abs(p.x), Math.abs(p.z)), kind).toBeLessThan(2.78); expect(Math.abs(p.x) + Math.abs(p.z), kind).toBeLessThan(5.12); }
    }
  }, 30_000);
  it('sounds and buzzes by how hard it was', () => {
    const felt = (strength: number): unknown[] => { const m = fight(setup()); m.bout.two[1].guard = 'tight'; m.bout.brain[1].look = m.bout.brain[1].next = 9; m.input(0, { ...flick(-1, 0, strength), keyed: true } as PlayerInput); return go(m, 0.6).flatMap((e) => (e.type === 'buzz' && e.slot === 0 ? [e.kind, e.quality] : e.type === 'hit' ? ['crack'] : [])); };
    expect([felt(0), felt(0.5), felt(1)]).toEqual([['cut', 'weak'], ['cut', 'good'], ['crack', 'cut', 'perfect']]);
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

describe('what it says to someone who goes on with what does not help', () => {
  const texts = (e: GameEvent[]): string[] => e.flatMap((x) => (x.type === 'toast' ? [x.text] : []));
  it('is what goes there, once the same guard stopped two in a row', () => {
    const m = fight(setup());
    const hook = (): string[] => { Object.assign(m.bout.two[1], { guard: 'wide', dodged: 0.9, wall: 100 }); Object.assign(m.bout.brain[1], { next: 9, look: 9 }); m.input(0, flick(-1, 0, 0.5)); return texts(go(m, 0.9)); };
    expect(hook()).toEqual([]);
    expect(hook()).toEqual(['Gloves at the sides: push straight!']);
  });
  it('is to lean, after they ducked into a hard one from below', () => {
    const m = fight(setup());
    m.bout.brain[1].next = 9;
    m.input(0, hold(0, 1));
    m.bout.throws(1, { kind: 'upper', hand: 'R', wind: 0.6, heavy: true }, 0.95);
    expect(texts(go(m, 0.8))).toContain('That came from below: lean aside!');
  });
});

it('takes a slow swing too', () => {
  expect(boxing.moves!.quick).toBeLessThan(300); // until 2027 it took 400 deg/s, and most punches of whoever was new were none
});
