import { HemisphereLight, InstancedMesh, Matrix4, PerspectiveCamera, Vector3, type Object3D } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import type { CameraPose, OwnScene, PlayerInput } from '../../../src/core/game.ts';
import { disposeTree } from '../../../src/core/render/dispose.ts';
import { LANE, LIMITS, loadPhysics, SPOTS } from '../../../src/games/bowling/lane.ts';
import { BowlingMatch, type BowlingView } from '../../../src/games/bowling/match.ts';
import { createBowlingScene } from '../../../src/games/bowling/render/scene.ts';

beforeAll(loadPhysics);
const match = (human: boolean): BowlingMatch =>
  new BowlingMatch({ mode: 'singles', length: 3, controllers: { 0: human ? 'human' : 'ai', 2: 'ai' }, difficulty: 'normal', seed: 4 });

/** Whether a 16:9 picture taken from `c` has the point in it. */
function sees(c: CameraPose, at: { x: number; y: number; z: number }): boolean {
  const cam = new PerspectiveCamera(c.fov, 16 / 9, 0.1, 200);
  cam.position.set(c.pos.x, c.pos.y, c.pos.z);
  cam.lookAt(c.look.x, c.look.y, c.look.z);
  cam.updateMatrixWorld();
  const p = new Vector3(at.x, at.y, at.z).project(cam);
  return Math.abs(p.x) < 1 && Math.abs(p.y) < 1 && p.z < 1;
}

/** Plays and draws the first turn after `i`, at `fps`. */
function draw(scene: OwnScene, m: BowlingMatch, fps: number, look: (v: BowlingView, c: CameraPose) => void, i?: PlayerInput): void {
  if (i) m.input(0, i);
  for (let t = 0; t < 40; t += 1 / fps) {
    for (const e of m.step(1 / fps)) scene.onEvent(e);
    const v = m.view.scene as BowlingView;
    scene.update(v, 1 / fps);
    look(v, scene.camera(v, 1 / fps));
    if (v.phase === 'show' && v.t > 1.6) return;
  }
  throw new Error('the turn did not end');
}

describe('the camera', () => {
  it.each([[0, 60], [0.5, 60], [1, 60], [1, 30]])('keeps the ball, thrown with power %f, in the picture at %i fps', (power, fps) => {
    const scene = createBowlingScene();
    const m = match(true);
    draw(scene, m, fps, (v, c) => {
      for (const n of [c.pos.x, c.pos.y, c.pos.z, c.look.x, c.look.y, c.look.z, c.fov]) expect(Number.isFinite(n)).toBe(true);
      if (v.phase === 'roll' && v.rolling && v.rolling.pos.y > 0 && v.rolling.pos.z > LANE.end) expect(sees(c, v.rolling.pos), `ball at ${v.rolling.pos.z}`).toBe(true);
      if (v.phase === 'roll' && v.hit && v.tense === null) for (const { x, z } of SPOTS) expect(sees(c, { x, y: 0.2, z })).toBe(true);
    }, { kind: 'throw', power, curve: 0 });
    m.dispose();
  });

  it.each([-LIMITS.x, 0, LIMITS.x])('goes past the bowler, not through them, with the aim at %f', (x) => {
    const scene = createBowlingScene();
    const m = match(true);
    m.input(0, { kind: 'aim', move: Math.sign(x) as -1 | 0 | 1, turn: 0 });
    for (let t = 0; t < 2; t += 1 / 60) {
      m.step(1 / 60);
      scene.update(m.view.scene, 1 / 60);
      scene.camera(m.view.scene, 1 / 60);
    }
    const heads: Object3D[] = [];
    scene.root.traverse((o) => { if (o.name === 'head') heads.push(o); });
    draw(scene, m, 60, (_, c) => {
      const at = heads[0]!.getWorldPosition(new Vector3());
      expect(at.distanceTo(new Vector3(c.pos.x, c.pos.y, c.pos.z))).toBeGreaterThan(0.9);
    }, { kind: 'throw', power: 1, curve: 0 });
    m.dispose();
  });

  it('shows a strike again from behind the pins, and then the bowler', () => {
    for (let seed = 1; seed < 20; seed++) {
      const scene = createBowlingScene();
      const m = new BowlingMatch({ mode: 'singles', length: 3, controllers: { 0: 'human', 2: 'ai' }, difficulty: 'normal', seed });
      const seen: { replay: boolean; t: number; z: number }[] = [];
      while ((m.view.scene as BowlingView).aim.x < 0.07) {
        m.input(0, { kind: 'aim', move: 1, turn: 0 });
        m.step(1 / 60);
      }
      m.input(0, { kind: 'throw', power: 0.5, curve: 0 });
      let v = m.view.scene as BowlingView;
      for (let t = 0; t < 40 && (v.phase !== 'show' || v.t < 1.6); t += 1 / 30) {
        for (const e of m.step(1 / 30)) scene.onEvent(e);
        v = m.view.scene as BowlingView;
        scene.update(v, 1 / 30);
        const { pos } = scene.camera(v, 1 / 30);
        if (v.phase === 'show') seen.push({ replay: v.replay !== null, t: v.t, z: pos.z });
      }
      const strike = v.result!.strike;
      m.dispose();
      if (!strike) continue;
      const again = seen.filter((s) => s.replay);
      expect(again.length).toBeGreaterThan(50);
      for (const s of again) expect(s.z).toBeLessThan(LANE.end);
      expect(seen.at(-1)!.z).toBeGreaterThan(-3);
      return;
    }
    throw new Error('no strike');
  });

  it('begins the next match right behind the bowler', () => {
    const scene = createBowlingScene();
    const m = match(false);
    draw(scene, m, 60, () => {});
    m.dispose();
    const next = match(true);
    const v = next.view.scene as BowlingView;
    scene.cut();
    scene.update(v, 1 / 60);
    expect(scene.camera(v, 1 / 60).pos.z).toBeGreaterThan(5);
  });
});

describe('the scene', () => {
  it('draws a whole game between computers, and is taken down after it', () => {
    const scene = createBowlingScene();
    const m = new BowlingMatch({ mode: 'doubles', length: 3, controllers: {}, difficulty: 'hard', seed: 2 });
    for (let t = 0; m.view.winner === null && t < 400; t += 1 / 20) {
      for (const e of m.step(1 / 20)) scene.onEvent(e);
      scene.update(m.view.scene, 1 / 20);
      scene.camera(m.view.scene, 1 / 20);
    }
    expect(m.view.winner).not.toBeNull();
    scene.update(m.view.scene, 1 / 20);
    disposeTree(scene.root);
  }, 20_000);

  it('goes dark for the last frame, slowly, and is light again for the next match', () => {
    const scene = createBowlingScene();
    const m = match(true);
    const lamp = scene.root.getObjectByProperty('isHemisphereLight', true) as HemisphereLight;
    const v = m.view.scene as BowlingView;
    const day = lamp.intensity;
    scene.update(v, 1 / 60);
    expect(lamp.intensity).toBe(day);
    scene.update({ ...v, frame: 2 }, 1 / 60);
    expect(lamp.intensity).toBeGreaterThan(day * 0.9);
    for (let t = 0; t < 4; t += 1 / 60) scene.update({ ...v, frame: 2 }, 1 / 60);
    expect(lamp.intensity).toBeLessThan(day * 0.3);
    scene.cut();
    expect(lamp.intensity).toBe(day);
    m.dispose();
  });

  it('has those who do not play bowl on other lanes, never on the one that is played on', () => {
    const scene = createBowlingScene();
    const m = match(true);
    const neighbours = Object.values(scene).find((o) => o?.constructor?.name === 'Neighbours') as { pins: InstancedMesh; balls: InstancedMesh };
    const at = new Matrix4();
    const rolled = new Set<number>();
    for (let t = 0; t < 14; t += 1 / 30) {
      scene.update(m.view.scene, 1 / 30);
      for (let i = 0; i < 3; i++) {
        neighbours.balls.getMatrixAt(i, at);
        const p = new Vector3().setFromMatrixPosition(at);
        if (p.z === 0 && p.x === 0) continue;
        rolled.add(i);
        expect(Math.abs(p.x)).toBeGreaterThan(LANE.half + LANE.gutter);
      }
      for (let i = 0; i < 30; i++) {
        neighbours.pins.getMatrixAt(i, at);
        expect(at.elements.every(Number.isFinite)).toBe(true);
      }
    }
    expect(rolled.size).toBe(3);
    m.dispose();
  });

  it('puts up the blocks of the frame, and takes them away for a match without', () => {
    const scene = createBowlingScene();
    const m = match(true);
    const v = m.view.scene as BowlingView;
    const count = (): number => { let n = 0; scene.root.traverse(() => { n++; }); return n; };
    scene.update(v, 1 / 60);
    const none = count();
    scene.update({ ...v, course: { no: 0, t: 1 } }, 1 / 60);
    expect(count()).toBe(none + 4); // two, and their reflections
    scene.update({ ...v, course: { no: 5, t: 1 } }, 1 / 60);
    expect(count()).toBe(none + 6); // and a groove for each
    scene.update(v, 1 / 60);
    expect(count()).toBe(none);
    m.dispose();
  });

  it('has a sound for the roll, the gutter, the pins and a strike', () => {
    const scene = createBowlingScene();
    expect(scene.sound({ type: 'fx', name: 'release' })).toBe('roll');
    expect(scene.sound({ type: 'fx', name: 'gutter' })).toBe('gutter');
    expect(scene.sound({ type: 'fx', name: 'pins', data: { n: 4 } })).toEqual({ pins: 4 });
    expect(scene.sound({ type: 'fx', name: 'counted' })).toBe('stopRoll');
    expect(scene.sound({ type: 'fx', name: 'impact', data: { hard: 0.4 } })).toEqual({ crash: 0.4 });
    expect(scene.sound({ type: 'fx', name: 'tense' })).toBe('tense');
    expect(scene.sound({ type: 'fx', name: 'bump' })).toBe('bump');
    expect(scene.sound({ type: 'fx', name: 'lastFrame' })).toBe('lights');
    const clear = (streak: number, split = false): unknown => scene.sound({ type: 'fx', name: 'clear', data: { streak, split } });
    expect([clear(0), clear(1), clear(0, true), clear(2)]).toEqual([{ fanfare: 1 }, { fanfare: 2 }, { fanfare: 2 }, { fanfare: 3 }]);
    expect(scene.sound({ type: 'toast', text: '7 pins' })).toBeNull();
  });
});
