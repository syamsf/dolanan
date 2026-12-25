import { Mesh, PerspectiveCamera, Vector3, type Object3D } from 'three';
import { describe, expect, it } from 'vitest';
import type { CameraPose, GameEvent, OwnScene } from '../../../src/core/game.ts';
import { createRng } from '../../../src/core/rng.ts';
import { disposeTree } from '../../../src/core/render/dispose.ts';
import { SwordMatch, type SwordView } from '../../../src/games/sword/match.ts';
import { createSwordScene } from '../../../src/games/sword/render/scene.ts';
import { DECK, WATER } from '../../../src/games/sword/rules.ts';
import { likeTheUser } from './players.ts';

const make = (o: { a?: 'human' | 'ai'; b?: 'human' | 'ai'; seed?: number } = {}): SwordMatch =>
  new SwordMatch({ mode: 'singles', length: 2, controllers: { 0: o.a ?? 'human', 2: o.b ?? 'ai' }, difficulty: 'normal', seed: o.seed ?? 1 });
const see = (m: SwordMatch): SwordView => m.view.scene as SwordView;

function lens(c: CameraPose): PerspectiveCamera {
  const cam = new PerspectiveCamera(c.fov, 16 / 9, 0.1, 200);
  cam.position.set(c.pos.x, c.pos.y, c.pos.z);
  cam.lookAt(c.look.x, c.look.y, c.look.z);
  cam.updateMatrixWorld();
  return cam;
}
/** Where on the screen, -1..1 each way; null behind the camera. */
function onScreen(c: CameraPose, at: { x: number; y: number; z: number }): Vector3 | null {
  const p = new Vector3(at.x, at.y, at.z).project(lens(c));
  return p.z < 1 ? p : null;
}
const sees = (c: CameraPose, at: { x: number; y: number; z: number }): boolean => {
  const p = onScreen(c, at);
  return p !== null && Math.abs(p.x) < 1 && Math.abs(p.y) < 1;
};
function frame(scene: OwnScene, m: SwordMatch, fps = 60, heard: GameEvent[] = []): CameraPose {
  for (const e of m.step(1 / fps)) { scene.onEvent(e); heard.push(e); }
  scene.update(m.view.scene, 1 / fps);
  const c = scene.camera(m.view.scene, 1 / fps);
  for (const n of [c.pos.x, c.pos.y, c.pos.z, c.look.x, c.look.y, c.look.z, c.fov]) expect(Number.isFinite(n)).toBe(true);
  return c;
}
/** The heads as they are drawn: that of slot 0 first. */
function drawn(scene: OwnScene): Vector3[] {
  const at: Vector3[] = [];
  scene.root.updateMatrixWorld(true);
  scene.root.traverse((o) => { if (o.name === 'helmet') at.push(o.getWorldPosition(new Vector3())); });
  return at;
}
const named = (scene: OwnScene, name: string): Object3D => scene.root.getObjectByName(name)!;
/** The slope of a line on the screen, 0..180 degrees. */
function slope(c: CameraPose, line: Object3D): number {
  line.updateWorldMatrix(true, false);
  const [a, b] = [-0.8, 0.8].map((x) => onScreen(c, line.localToWorld(new Vector3(x, 0, 0)))!);
  return (((Math.atan2(b!.y - a!.y, (b!.x - a!.x) * (16 / 9)) * 180) / Math.PI) + 180) % 180;
}
const apart = (a: number, b: number): number => Math.min((a - b + 360) % 180, (b - a + 360) % 180);

describe('the camera', () => {
  it.each([1, 2, 3, 4])('has both of them in the picture through a whole match, seed %i', (seed) => {
    const scene = createSwordScene();
    const m = make({ seed });
    const act = likeTheUser(createRng(seed), 'normal');
    let [cut, all] = [0, 0];
    for (let i = 0; i < 60 * 240 && see(m).phase !== 'over'; i++) {
      for (const input of act(see(m), 1 / 60)) m.input(0, input);
      const c = frame(scene, m);
      const v = see(m);
      expect(c.pos.y).toBeGreaterThan(1);
      if (v.phase !== 'fight') continue;
      const heads = drawn(scene);
      expect(heads).toHaveLength(2);
      for (const h of heads) expect(sees(c, h), `${v.clock} s, a head at ${h.toArray()}`).toBe(true);
      expect(sees(c, { ...heads[1]!, y: 0.1 }), `${v.clock} s, the feet of the other one`).toBe(true);
      if (!sees(c, { ...heads[0]!, y: 0.1 })) cut++;
      all++;
    }
    expect(see(m).phase).toBe('over');
    expect(cut / all).toBeLessThan(0.05); // their own feet, for a moment after a push
  });

  it('sees the fall under the scoreboard, and the splash', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const scene = createSwordScene();
      const m = make({ seed, a: 'ai' });
      let seen = 0;
      for (let i = 0; i < 60 * 240 && see(m).phase !== 'over'; i++) {
        const c = frame(scene, m);
        const v = see(m);
        const down = v.fighters.find((f) => f.fallen);
        if (v.phase !== 'fall' || !down || v.t < 1) continue;
        const p = onScreen(c, { ...down.pos, y: Math.max(down.pos.y + 1, WATER) })!;
        expect(Math.abs(p.x)).toBeLessThan(0.95);
        expect(p.y).toBeLessThan(0.8);
        expect(p.y).toBeGreaterThan(-1);
        seen++;
      }
      expect(seen).toBeGreaterThan(30);
    }
  });

  it('shows the winner beside the results, with nobody in front of them', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const scene = createSwordScene();
      const m = make({ seed, a: 'ai' });
      for (let i = 0; i < 60 * 240 && m.view.winner === null; i++) frame(scene, m);
      let c = frame(scene, m);
      for (let i = 0; i < 180; i++) c = frame(scene, m);
      const v = see(m);
      const [up, down] = m.view.winner === 0 ? [v.fighters[0], v.fighters[1]] : [v.fighters[1], v.fighters[0]];
      const p = onScreen(c, { ...up.pos, y: 1.3 })!;
      expect(Math.abs(p.x)).toBeGreaterThan(0.4);
      expect(Math.abs(p.x)).toBeLessThan(0.85);
      expect(Math.abs(down.pos.z)).toBeGreaterThan(DECK.reach[0]);
      expect(down.pos.y).toBeLessThan(WATER);
      expect(sees(c, { ...down.pos, y: down.pos.y + 1.5 })).toBe(false);
    }
  });
});

describe('the lines', () => {
  it.each([30, 60])('are there only when the match gives them, at the slope it gives, at %i fps', (fps) => {
    const scene = createSwordScene();
    const m = make({ seed: 5 });
    const [open, cover] = [named(scene, 'open'), named(scene, 'cover')];
    let [greens, yellows] = [0, 0];
    for (let i = 0; i < fps * 14; i++) {
      const c = frame(scene, m, fps);
      const { help } = see(m);
      expect(open.visible).toBe(help?.open != null);
      expect(cover.visible).toBe(help?.cover != null);
      if (open.visible) { greens++; expect(apart(slope(c, open), help!.open!)).toBeLessThan(6); }
      if (cover.visible) { yellows++; expect(apart(slope(c, cover), help!.cover!)).toBeLessThan(6); }
    }
    expect(greens).toBeGreaterThan(20);
    expect(yellows).toBeGreaterThan(20);
  });
});

describe('the scene', () => {
  it('draws whole matches with few enough meshes and a sound for all that is heard, and is taken down after', () => {
    const scene = createSwordScene();
    const heard: GameEvent[] = [];
    let most = 0;
    for (const seed of [1, 2, 3]) {
      const m = make({ seed, a: 'ai' });
      scene.cut();
      for (let i = 0; i < 30 * 240 && m.view.winner === null; i++) {
        frame(scene, m, 30, heard);
        let n = 0;
        scene.root.traverseVisible((o) => {
          if (!(o instanceof Mesh)) return;
          n++;
          for (const k of o.matrixWorld.elements) if (!Number.isFinite(k)) throw new Error(`${o.name || o.type} is nowhere, ${see(m).clock} s`);
        });
        most = Math.max(most, n);
      }
    }
    expect(most).toBeGreaterThan(40);
    expect(most).toBeLessThanOrEqual(200);
    const fx = new Set(heard.flatMap((e) => (e.type === 'fx' ? [e.name] : [])));
    expect([...fx]).toEqual(expect.arrayContaining(['whoosh', 'hit', 'block', 'splash']));
    for (const name of [...fx, 'glance', 'clash', 'creak', 'drop']) expect(scene.sound({ type: 'fx', name, data: { fast: 0.5 } }), name).not.toBeNull();
    expect(scene.sound({ type: 'toast', text: 'HIT!' })).toBeNull();
    disposeTree(scene.root);
  }, 20_000);
});
