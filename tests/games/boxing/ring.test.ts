import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Desk } from '../../../src/core/audio.ts';
import type { GameEvent, SoundCue } from '../../../src/core/game.ts';
import { BoxMatch } from '../../../src/games/boxing/match.ts';
import { arena } from '../../../src/games/boxing/render/place.ts';
import { loadPhysics } from '../../../src/games/boxing/render/ragdoll.ts';
import { Ropes } from '../../../src/games/boxing/render/ropes.ts';
import { createBoxScene } from '../../../src/games/boxing/render/scene.ts';
import { soundOf, thud } from '../../../src/games/boxing/render/sounds.ts';
import { RING } from '../../../src/games/boxing/rules.ts';
import { play, see, setup } from './play.ts';

const DT = 1 / 60;
const run = (r: Ropes, sec: number, balls: Parameters<Ropes['update']>[1] = [], dt = DT): void => { for (let t = 0; t < sec; t += dt) r.update(dt, balls); };

describe('the ropes', () => {
  /** Someone who leans 0.2 m further out than the ropes are, on each side: at -x, +x, -z and +z. */
  const leans = [[-3, 0], [3, 0], [0, -3], [0, 3]].map(([x, z]) => [{ x: x!, y: 1.2, z: z!, r: 0.1 }]);
  it('give way where someone leans on them, and nowhere else', () => {
    leans.forEach((balls, side) => {
      const r = new Ropes(2.9);
      run(r, 0.3, balls);
      [0, 1, 2, 3].forEach((s) => { if (s === side) expect(r.out(s)).toBeCloseTo(0.2, 1); else expect(r.out(s)).toBeLessThan(0.01); });
    });
  });
  it('swing back when let go, and come to rest', () => {
    const r = new Ropes(2.9);
    run(r, 0.3, leans[1]);
    let least = 1;
    for (let t = 0; t < 1; t += DT) { r.update(DT, []); least = Math.min(least, r.out(1)); }
    expect(least).toBeLessThan(0.05);
    run(r, 5);
    expect(r.out(1)).toBeLessThan(0.003);
  });
  it('never fly apart, however slow the computer is', () => {
    for (const dt of [1 / 144, 1 / 20, 0.5]) {
      const r = new Ropes(2.9);
      run(r, 3, leans[3], dt);
      r.jolt(1);
      run(r, 3, [], dt);
      for (const s of [0, 1, 2, 3]) expect(Math.abs(r.out(s)), `${dt}`).toBeLessThan(0.3);
      for (const m of r.sides) for (const x of m.instanceMatrix.array) expect(Number.isFinite(x)).toBe(true);
    }
  });
  it('stand still while the picture does', () => {
    const r = new Ropes(2.9);
    run(r, 0.3, leans[0]);
    const was = [...r.sides[0]!.instanceMatrix.array];
    r.update(0, []);
    expect([...r.sides[0]!.instanceMatrix.array]).toEqual(was);
  });
  it('do not stand before whoever looks over them', () => {
    const a = arena(RING.half), seen = (): boolean[] => a.ropes.sides.map((s) => s.visible);
    a.clear(0, 3.5);
    expect(seen()).toEqual([true, true, true, false]);
    a.clear(-3.5, 0);
    expect(seen()).toEqual([false, true, true, true]);
    a.whole();
    expect(seen()).toEqual([true, true, true, true]);
  });
});

describe('the ring', () => {
  beforeAll(loadPhysics);
  const fight = (x: number, z: number): { m: BoxMatch; scene: ReturnType<typeof createBoxScene> } => {
    const m = new BoxMatch(setup()), scene = createBoxScene(), [me, foe] = m.bout.two;
    for (let i = 0; i < 110; i++) m.step(DT);
    for (const b of m.bout.brain) b.next = b.look = 99;
    const l = Math.hypot(x, z);
    Object.assign(foe, { x, z, turn: Math.atan2(x, z) });
    Object.assign(me, { x: x * (1 - 1.3 / l), z: z * (1 - 1.3 / l), turn: Math.atan2(-x, -z) });
    return { m, scene };
  };
  it('has its ropes bulge behind whoever is thrown into them, on that side only', () => {
    for (const [side, x, z] of [[0, -2.4, 0], [1, 2.4, 0], [2, 0, -2.4], [3, 0, 2.4]] as const) {
      const { m, scene } = fight(x, z), b = m.bout.two[1], l = Math.hypot(x, z), most = [0, 0, 0, 0];
      b.hurt = { t: 0, kind: 'straight', hand: 'R', power: 1, was: 'hit' };
      Object.assign(b, { vx: (x / l) * 4, vz: (z / l) * 4 });
      const heard: GameEvent[] = [];
      for (let i = 0; i < 40; i++) { heard.push(...m.step(DT)); scene.update(see(m), DT); most.forEach((_, s) => { most[s] = Math.max(most[s]!, scene.ropes.out(s)); }); }
      expect(most[side], `${side}`).toBeGreaterThan(0.1);
      for (const s of [0, 1, 2, 3]) if (s !== side) expect(most[s]).toBeLessThan(0.08);
      expect(heard.some((e) => e.type === 'fx' && e.name === 'rope')).toBe(true);
    }
  });
  it('has whoever falls against the ropes end up on the canvas, inside them', () => {
    for (const kind of ['straight', 'hook', 'upper', 'body'] as const) for (const hand of ['R', 'L'] as const) {
      const { m, scene } = fight(0, 2.55), b = m.bout.two[1];
      b.hp = 0.1;
      b.guard = kind === 'hook' ? 'tight' : 'wide';
      m.bout.throws(0, { kind, hand, wind: 0.15, heavy: true }, 0.95);
      for (let i = 0; i < 3.5 / DT; i++) { m.step(DT); scene.update(see(m), DT); }
      expect(see(m).boxers[1].state, kind).not.toBe('up');
      for (const n of ['head', 'chest', 'pelvis'] as const) { const p = scene.men[1].bone(n); expect(Math.max(Math.abs(p.x), Math.abs(p.z)), `${kind} ${hand} ${n}`).toBeLessThan(2.85); }
      expect(scene.men[1].bone('chest').y, `${kind} ${hand}`).toBeLessThan(0.45);
    }
  }, 30_000);
  it('keeps its corners and ropes where they are for both sides, as the boxers are', () => {
    const { m, scene } = fight(0, 2), at = (): Vector3 => scene.ropes.group.getWorldPosition(new Vector3());
    scene.update(see(m), DT);
    for (const side of [0, 1] as const) {
      scene.camera(see(m), DT, { side, camera: 'half' });
      scene.root.updateMatrixWorld(true);
      expect(at().length()).toBe(0);
      expect(scene.ropes.group.getWorldQuaternion(scene.root.quaternion.clone()).w).toBeCloseTo(1);
    }
  });
});

describe('what is heard', () => {
  interface Heard { calls: number[][]; loud: number }
  const listen = (c: SoundCue | null): Heard => {
    const h: Heard = { calls: [], loud: 0 }, hear = (sec: number, loud: number, n: number[]): void => { h.calls.push(n); h.loud += sec * loud; };
    const desk: Desk = { noise: (sec, f, loud, q = 1, late = 0, to = f, rise = 0) => hear(sec, loud, [sec, f, loud, q, late, to, rise]), tone: (f, to, sec, loud, late = 0) => hear(sec, loud, [f, to, sec, loud, late]), hum: () => {} };
    if (c && typeof c === 'object' && 'own' in c) c.own(desk);
    return h;
  };
  it('is everything that happens, and nothing a browser cannot play', () => {
    const names = new Set<string>();
    for (const seed of [1, 2, 3]) for (const e of play(setup({ seed }), { sees: 0.5, reads: 0.8, rate: 0.9 }).events) {
      if (e.type !== 'fx') continue;
      names.add(e.name);
      const { calls } = listen(soundOf(e));
      expect(calls.length, e.name).toBeGreaterThan(0);
      for (const x of calls.flat()) expect(Number.isFinite(x) && x >= 0, e.name).toBe(true);
      for (const [a, b, c] of calls) expect(Math.min(a!, b!, c!), e.name).toBeGreaterThan(0); // no sound lasts no time, or is at 0 Hz
    }
    for (const n of ['bell', 'blow', 'dizzy', 'down', 'pad', 'past', 'rope', 'swish', 'tick', 'warn', 'won']) expect([...names], n).toContain(n);
  }, 20_000);
  it('is louder the harder it was', () => {
    for (const name of ['blow', 'pad', 'swish']) {
      const loud = [0.15, 0.4, 0.7, 1].map((power) => listen(soundOf({ type: 'fx', name, data: { power } })).loud);
      expect([...loud].sort((a, b) => a - b), name).toEqual(loud);
    }
    expect(listen(thud(4)).loud).toBeGreaterThan(2 * listen(thud(1)).loud);
  });
  it('is a body on the boards when it meets them, and not before', () => {
    const m = new BoxMatch(setup()), scene = createBoxScene();
    for (let i = 0; i < 110; i++) m.step(DT);
    m.bout.two[0].hp = 0.1;
    const first = (is: () => boolean): number => { for (let i = 0; i < 600; i++) { m.step(DT); scene.update(see(m), DT); if (is()) return i * DT; } return -1; };
    first(() => see(m).phase === 'down');
    scene.noises();
    const at = first(() => scene.noises().some((c) => listen(c).loud > 0.3)); // a boot is far quieter
    expect(at).toBeGreaterThan(0.2);
    expect(at).toBeLessThan(3);
    expect(Math.min(scene.men[0].bone('pelvis').y, scene.men[0].bone('chest').y, scene.men[0].head.y)).toBeLessThan(0.45);
    expect(scene.noises()).toEqual([]); // told once
  });
});
