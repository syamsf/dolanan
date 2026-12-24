import { Mesh, PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { CameraPose, OwnScene } from '../../../src/core/game.ts';
import { disposeTree } from '../../../src/core/render/dispose.ts';
import { rightAim } from '../../../src/games/archery/ai.ts';
import { ArcheryMatch, type ArcheryView } from '../../../src/games/archery/match.ts';
import { createArcheryScene } from '../../../src/games/archery/render/scene.ts';

const match = (o: { length?: number; seed?: number; ai?: boolean } = {}): ArcheryMatch =>
  new ArcheryMatch({ mode: 'singles', length: o.length ?? 3, controllers: { 0: o.ai ? 'ai' : 'human', 2: 'human' }, difficulty: 'normal', seed: o.seed ?? 4 });
const view = (m: ArcheryMatch): ArcheryView => m.view.scene as ArcheryView;

function lens(c: CameraPose): PerspectiveCamera {
  const cam = new PerspectiveCamera(c.fov, 16 / 9, 0.1, 200);
  cam.position.set(c.pos.x, c.pos.y, c.pos.z);
  cam.lookAt(c.look.x, c.look.y, c.look.z);
  cam.updateMatrixWorld();
  return cam;
}
function sees(c: CameraPose, at: { x: number; y: number; z: number }): boolean {
  const p = new Vector3(at.x, at.y, at.z).project(lens(c));
  return Math.abs(p.x) < 1 && Math.abs(p.y) < 1 && p.z < 1;
}
function frame(scene: OwnScene, m: ArcheryMatch, fps = 60): CameraPose {
  for (const e of m.step(1 / fps)) scene.onEvent(e);
  scene.update(m.view.scene, 1 / fps);
  const c = scene.camera(m.view.scene, 1 / fps);
  for (const n of [c.pos.x, c.pos.y, c.pos.z, c.look.x, c.look.y, c.look.z, c.fov]) expect(Number.isFinite(n)).toBe(true);
  return c;
}
const drawn = (scene: OwnScene): number => {
  let n = 0;
  scene.root.traverseVisible((o) => { if (o instanceof Mesh) n++; });
  return n;
};

describe('the camera', () => {
  it.each([30, 60])('looks along the aim while a person pulls, at %i fps', (fps) => {
    const scene = createArcheryScene();
    const m = match();
    frame(scene, m, fps);
    for (let t = 0; t < 1.5; t += 1 / fps) {
      const aim = { yaw: 6 * Math.sin(t * 3), pitch: 3 * Math.cos(t * 4) };
      m.input(0, { kind: 'draw', pull: Math.min(1, t), ...aim });
      const c = frame(scene, m, fps);
      if (t < 0.6) continue;
      const way = lens(c).getWorldDirection(new Vector3());
      const [y, p] = [aim.yaw * Math.PI / 180, aim.pitch * Math.PI / 180];
      const want = new Vector3(Math.sin(y) * Math.cos(p), Math.sin(p), -Math.cos(y) * Math.cos(p));
      expect((way.angleTo(want) * 180) / Math.PI).toBeLessThan(0.05);
      expect(new Vector3(c.pos.x, c.pos.y, c.pos.z).distanceTo(new Vector3(0, 1.6, 0))).toBeLessThan(1e-6);
    }
  });

  it('comes closer the further off the target is, and goes back when the string is let down', () => {
    const scene = createArcheryScene();
    const m = match();
    const wide = frame(scene, m);
    m.input(0, { kind: 'draw', pull: 1, yaw: 0, pitch: 0 });
    let c = wide;
    for (let i = 0; i < 90; i++) c = frame(scene, m);
    expect(c.fov).toBeLessThan(26);
    m.input(0, { kind: 'draw', pull: null, yaw: 0, pitch: 0 });
    for (let i = 0; i < 120; i++) c = frame(scene, m);
    expect(c.pos.z).toBeCloseTo(wide.pos.z, 1);
  });

  it('has the target in the picture before every arrow, and the arrow in it once it is there', () => {
    for (const seed of [1, 2, 3]) {
      const scene = createArcheryScene();
      const m = match({ length: 4, seed });
      while (view(m).phase !== 'over') {
        const c = frame(scene, m);
        const v = view(m);
        if (v.phase === 'aim') {
          expect(sees(c, v.centre), `aim, seed ${seed}, target ${v.target}: ${JSON.stringify([c, v.centre])}`).toBe(true);
          const aim = rightAim(v.spec, v.wind, v.clock);
          m.input(v.slot, { kind: 'loose', pull: 1, yaw: aim.yaw + (v.arrow - 1) * 0.5, pitch: aim.pitch });
        }
        if (v.phase === 'show' && v.t > 0.8) {
          expect(sees(c, v.centre), `seed ${seed}, target ${v.target}, arrow ${v.arrow}, ${v.t} s: ${JSON.stringify([c, v.centre])}`).toBe(true);
          const last = v.stuck.at(-1);
          if (v.result!.stuck) expect(sees(c, { x: v.centre.x + last!.dx, y: v.centre.y + last!.dy, z: v.centre.z })).toBe(true);
        }
      }
    }
  });

  it('watches the computer from behind, and never shows its sight', () => {
    const scene = createArcheryScene();
    const m = match({ ai: true });
    while (view(m).phase === 'aim') {
      const c = frame(scene, m);
      if (view(m).phase !== 'aim') break;
      expect(c.pos.z).toBeGreaterThan(2);
      expect(scene.root.getObjectByName('sight')!.visible).toBe(false);
    }
  });

  it('begins the next match behind the archer', () => {
    const scene = createArcheryScene();
    const m = match();
    m.input(0, { kind: 'loose', pull: 1, yaw: 0, pitch: 0 });
    for (let i = 0; i < 60; i++) frame(scene, m);
    scene.cut();
    expect(frame(scene, match()).pos.z).toBeGreaterThan(2);
  });
});

describe('the scene', () => {
  it('draws a whole game between computers, with few enough meshes, and is taken down after it', () => {
    const scene = createArcheryScene();
    const m = new ArcheryMatch({ mode: 'doubles', length: 4, controllers: {}, difficulty: 'easy', seed: 2 });
    let most = 0;
    for (let t = 0; m.view.winner === null && t < 400; t += 1 / 20) {
      frame(scene, m, 20);
      most = Math.max(most, drawn(scene));
    }
    expect(m.view.winner).not.toBeNull();
    frame(scene, m, 20);
    expect(most).toBeGreaterThan(20);
    expect(most).toBeLessThanOrEqual(200);
    disposeTree(scene.root);
  }, 20_000);

  it('does not leave an arrow hanging in the air behind the bank', () => {
    for (const pitch of [3, 5, 7, 9, 14]) {
      const scene = createArcheryScene();
      const m = match();
      m.input(0, { kind: 'loose', pull: 1, yaw: -30, pitch });
      while (view(m).phase !== 'show') frame(scene, m);
      frame(scene, m);
      const [lost] = view(m).lost;
      let seen = false;
      scene.root.traverseVisible((o) => { if (o.position.distanceTo(new Vector3(lost!.pos.x, lost!.pos.y, lost!.pos.z)) < 1e-6) seen = true; });
      expect(seen, `${pitch} degrees up, at ${JSON.stringify(lost!.pos)}`).toBe(lost!.pos.z > -67);
    }
  });

  it('has a sound for the pull, the release, the hit and a ten', () => {
    const scene = createArcheryScene();
    expect(scene.sound({ type: 'fx', name: 'creak' })).toBe('creak');
    expect(scene.sound({ type: 'fx', name: 'loose' })).toBe('loose');
    expect(scene.sound({ type: 'fx', name: 'thud' })).toBe('thud');
    expect(scene.sound({ type: 'fx', name: 'ten' })).toBe('cheer');
    expect(scene.sound({ type: 'toast', text: '7 points' })).toBeNull();
  });
});
