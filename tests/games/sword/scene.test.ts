import { CapsuleGeometry, Mesh, PerspectiveCamera, Vector3, type Object3D } from 'three';
import { describe, expect, it } from 'vitest';
import { HALF_ASPECT, turnPose, type View } from '../../../src/core/follow.ts';
import type { CameraPose, GameEvent, OwnScene, PlayerInput } from '../../../src/core/game.ts';
import { createRng } from '../../../src/core/rng.ts';
import { disposeTree } from '../../../src/core/render/dispose.ts';
import { SwordMatch, type SwordView } from '../../../src/games/sword/match.ts';
import { createSwordScene } from '../../../src/games/sword/render/scene.ts';
import { DECK, WATER } from '../../../src/games/sword/rules.ts';
import { likeTheUser } from './players.ts';

const make = (o: { a?: 'human' | 'ai'; b?: 'human' | 'ai'; seed?: number } = {}): SwordMatch =>
  new SwordMatch({ mode: 'singles', length: 2, controllers: { 0: o.a ?? 'human', 2: o.b ?? 'ai' }, difficulty: 'normal', seed: o.seed ?? 1 });
const see = (m: SwordMatch): SwordView => m.view.scene as SwordView;

function lens(c: CameraPose, aspect = 16 / 9): PerspectiveCamera {
  const cam = new PerspectiveCamera(c.fov, aspect, 0.1, 200);
  cam.position.set(c.pos.x, c.pos.y, c.pos.z);
  cam.lookAt(c.look.x, c.look.y, c.look.z);
  cam.updateMatrixWorld();
  return cam;
}
/** Where on the screen, -1..1 each way; null behind the camera. */
function onScreen(c: CameraPose, at: { x: number; y: number; z: number }, aspect?: number): Vector3 | null {
  const p = new Vector3(at.x, at.y, at.z).project(lens(c, aspect));
  return p.z < 1 ? p : null;
}
const sees = (c: CameraPose, at: { x: number; y: number; z: number }, aspect?: number): boolean => {
  const p = onScreen(c, at, aspect);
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

  it.each([1, 2, 3, 4, 5, 6])('sees the fall under the scoreboard, and the splash, seed %i', (seed) => {
    const scene = createSwordScene();
    const m = make({ seed, a: 'ai' });
    let seen = 0;
    for (let i = 0; i < 60 * 240 && see(m).phase !== 'over'; i++) {
      const c = frame(scene, m);
      const v = see(m);
      const down = v.fighters.find((f) => f.fallen);
      if (v.phase !== 'fall' || !down || v.t < 1 || v.replay !== null) continue;
      const p = onScreen(c, { ...down.pos, y: Math.max(down.pos.y + 1, WATER) })!;
      expect(Math.abs(p.x)).toBeLessThan(0.95);
      expect(p.y).toBeLessThan(0.8);
      expect(p.y).toBeGreaterThan(-1);
      seen++;
    }
    expect(seen).toBeGreaterThan(30);
  });

  it.each([1, 2, 3, 4, 5, 6])('shows the winner beside the results, with nobody in front of them, seed %i', (seed) => {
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
  });
});

const HALVES: readonly View[] = [{ side: 0, camera: 'half' }, { side: 1, camera: 'half' }];
const OWN: readonly View[] = [{ side: 0, camera: 'solo' }, { side: 1, camera: 'solo' }];
/** Two people who swing now and then, not both the same. */
const both = (rng: () => number): PlayerInput[] => {
  const a = rng() * Math.PI * 2;
  return rng() < 0.04 ? [{ kind: 'cut', x: Math.cos(a), y: Math.sin(a), strength: rng() }] : rng() < 0.05 ? [{ kind: 'hold', x: Math.cos(a), y: Math.sin(a) }] : [];
};

describe.each([['half a screen', HALVES, HALF_ASPECT], ['a screen of their own', OWN, 16 / 9]] as const)('two people, each at %s', (_, views, aspect) => {
  it.each([1, 2, 3, 4])('see both of them through the fight, the fall, and the winner, seed %i', (seed) => {
    const scene = createSwordScene();
    expect(scene.sides).toBe(true);
    const m = make({ seed, b: 'human' });
    const rng = createRng(seed);
    const seen = { fight: 0, cut: 0, fall: 0 };
    let poses: CameraPose[] = [];
    const next = (): void => {
      for (const e of m.step(1 / 60)) scene.onEvent(e);
      scene.update(m.view.scene, 1 / 60);
      poses = views.map((v) => scene.camera(m.view.scene, 1 / 60, v));
    };
    for (let i = 0; i < 60 * 240 && m.view.winner === null; i++) {
      for (const slot of [0, 2]) for (const p of both(rng)) m.input(slot, p);
      next();
      const v = see(m);
      const heads = drawn(scene);
      const down = v.fighters.find((f) => f.fallen);
      poses.forEach((c, me) => {
        if (v.phase === 'fight') {
          seen.fight++;
          for (const h of heads) expect(sees(c, h, aspect), `${v.clock} s, side ${me}, a head at ${h.toArray()}`).toBe(true);
          expect(sees(c, { ...heads[1 - me]!, y: 0.1 }, aspect), 'the feet of the other one').toBe(true);
          if (!sees(c, { ...heads[me]!, y: 0.1 }, aspect)) seen.cut++;
          // Whoever looks is nearer, and stands to the left of the other one's middle: it is their right shoulder.
          expect(Math.sign(c.pos.z - v.fighters[1 - me]!.pos.z)).toBe(me === 0 ? 1 : -1);
        } else if (v.phase === 'fall' && down && v.t > 1 && v.replay === null) {
          seen.fall++;
          const p = onScreen(c, { ...down.pos, y: Math.max(down.pos.y + 1, WATER) }, aspect)!;
          expect(Math.abs(p.x)).toBeLessThan(0.95);
          expect(Math.abs(p.y)).toBeLessThan(0.95);
        }
      });
    }
    expect(m.view.winner).not.toBeNull();
    expect(seen.cut / seen.fight).toBeLessThan(0.05);
    expect(seen.fall).toBeGreaterThan(30);
    for (let i = 0; i < 200; i++) next();
    const up = see(m).fighters[m.view.winner!];
    poses.forEach((c, me) => {
      const p = onScreen(c, { ...up.pos, y: 1.3 }, aspect)!;
      // Beside the results, which stand in the middle of the whole screen.
      const x = aspect === HALF_ASPECT ? (me === 0 ? p.x : -p.x) : p.x;
      expect(x).toBeLessThan(-0.3);
      expect(x).toBeGreaterThan(-0.85);
    });
  });

  it('are shown the same fight, turned half round', () => {
    const scene = createSwordScene();
    const m = make({ b: 'human' });
    for (let i = 0; i < 200; i++) {
      m.step(1 / 60);
      scene.update(m.view.scene, 1 / 60);
      const [a, b] = views.map((v) => scene.camera(m.view.scene, 1 / 60, v)) as [CameraPose, CameraPose];
      const t = turnPose(b, 1);
      for (const k of ['pos', 'look'] as const) for (const x of ['x', 'y', 'z'] as const) expect(a[k][x]).toBeCloseTo(t[k][x], 9);
    }
  });
});

it('a camera moves the same whether there is another one or not', () => {
  const run = (views: readonly View[]): CameraPose => {
    const scene = createSwordScene();
    const m = make({ b: 'human' });
    let c!: CameraPose;
    for (let i = 0; i < 300; i++) {
      if (i === 200) m.input(0, { kind: 'cut', x: 1, y: 0, strength: 1 });
      m.step(1 / 60);
      scene.update(m.view.scene, 1 / 60);
      c = views.map((v) => scene.camera(m.view.scene, 1 / 60, v))[0]!;
    }
    return c;
  };
  expect(run(HALVES)).toEqual(run(HALVES.slice(0, 1)));
});

it('someone whose place the computer takes keeps their view', () => {
  const scene = createSwordScene();
  const m = make({ b: 'human' });
  let c!: CameraPose;
  for (let i = 0; i < 400; i++) {
    if (i === 100) { m.setController(0, 'ai'); m.setController(2, 'ai'); }
    m.step(1 / 60);
    scene.update(m.view.scene, 1 / 60);
    c = scene.camera(m.view.scene, 1 / 60, HALVES[1]);
    if (see(m).phase === 'fight') expect(c.pos.z).toBeLessThan(-2);
  }
});

describe('a hit that can be seen', () => {
  const two = (): { scene: OwnScene; m: SwordMatch; go: (sec: number, fps?: number) => CameraPose } => {
    const scene = createSwordScene();
    const m = make({ b: 'human' });
    const go = (sec: number, fps = 60): CameraPose => { let c!: CameraPose; for (let i = 0; i < Math.round(sec * fps); i++) c = frame(scene, m, fps); return c; };
    while (see(m).phase !== 'fight') frame(scene, m);
    go(0.3);
    return { scene, m, go };
  };
  /** How far the tip of a sword is bent from its line, m. */
  const bent = (scene: OwnScene, i: 0 | 1): number => {
    const swords: Object3D[] = [];
    scene.root.traverse((o) => { if (o.name === 'sword') swords.push(o); });
    let most = 0;
    swords[i]!.traverse((o) => {
      if (!(o instanceof Mesh) || !(o.geometry instanceof CapsuleGeometry)) return;
      const at = o.geometry.attributes.position!;
      for (let k = 0; k < at.count; k++) most = Math.max(most, Math.hypot(at.getX(k), at.getZ(k)));
    });
    return most;
  };
  const still = 0.09; // the thickest part of the light around it

  it.each([30, 60, 144])('bends both swords as they meet, and they are straight again soon after, at %i fps', (fps) => {
    const { scene, m, go } = two();
    m.input(2, { kind: 'hold', x: 0, y: 1 });
    go(0.8, fps);
    expect(bent(scene, 0)).toBeLessThan(still);
    m.input(0, { kind: 'cut', x: 1, y: 0, strength: 0.8 });
    let most = [0, 0];
    for (let i = 0; i < 0.6 * fps; i++) { frame(scene, m, fps); most = [Math.max(most[0]!, bent(scene, 0)), Math.max(most[1]!, bent(scene, 1))]; }
    for (const far of most) { expect(far).toBeGreaterThan(still + 0.03); expect(far).toBeLessThan(0.45); }
    go(2, fps);
    for (const i of [0, 1] as const) expect(bent(scene, i)).toBeLessThan(still);
  });

  it('takes the camera closer for a moment, and back', () => {
    const { m, go } = two();
    const was = go(0.5);
    m.input(0, { kind: 'cut', x: 1, y: 0, strength: 1 });
    const fovs = Array.from({ length: 40 }, () => go(1 / 60).fov);
    expect(Math.min(...fovs)).toBeLessThan(was.fov - 1.5);
    expect(go(2).fov).toBeCloseTo(was.fov, 2);
  });

  it.each([[0, 'solo'], [1, 'solo'], [0, 'half'], [1, 'half']] as const)('is shown again when it wins the match, with whoever flies in the picture from the blow to the water, side %i, %s', (side, camera) => {
    const scene = createSwordScene();
    const m = make({ b: 'human' });
    const at: View = { side, camera };
    const inside = m as unknown as { mid: number; won: number[]; two: { charge: number }[] };
    let c!: CameraPose;
    const next = (): void => { for (const e of m.step(1 / 60)) scene.onEvent(e); scene.update(m.view.scene, 1 / 60); c = scene.camera(m.view.scene, 1 / 60, at); };
    while (see(m).phase !== 'fight') next();
    for (let i = 0; i < 30; i++) next();
    inside.mid = -1.4;
    inside.won = [1, 1];
    inside.two[0]!.charge = 2;
    for (let i = 0; i < 30; i++) next();
    m.input(0, { kind: 'cut', x: -1, y: 0, strength: 1 });
    let [shown, together] = [0, 0];
    const feet: number[] = [];
    while (see(m).phase !== 'over') {
      next();
      if (see(m).replay === null) continue;
      const heads = drawn(scene);
      const aspect = camera === 'half' ? HALF_ASPECT : 16 / 9;
      shown++;
      expect(sees(c, heads[1]!, aspect), `${see(m).replay}`).toBe(true);
      if (sees(c, heads[0]!, aspect)) together++;
      feet.push(heads[1]!.z);
    }
    expect(shown).toBeGreaterThan(150);
    expect(together / shown).toBeGreaterThan(0.4);
    expect(feet[0]!).toBeGreaterThan(-3.2); // back on the deck ...
    expect(feet.at(-1)!).toBeLessThan(-6); // ... and off it once more
    for (let i = 0; i < 30; i++) next();
    expect(see(m).phase).toBe('over');
    expect(sees(c, drawn(scene)[0]!, camera === 'half' ? HALF_ASPECT : 16 / 9)).toBe(true);
  });

  it('leaves nothing of a match in the next one', () => {
    const { scene, m, go } = two();
    m.input(0, { kind: 'cut', x: 1, y: 0, strength: 1 });
    go(0.2);
    scene.cut();
    const other = make({ seed: 3 });
    for (let i = 0; i < 20; i++) frame(scene, other);
    expect(bent(scene, 0)).toBeLessThan(still);
    const lone = createSwordScene();
    const same = make({ seed: 3 });
    let c!: CameraPose;
    for (let i = 0; i < 20; i++) c = frame(lone, same);
    expect(frame(scene, other)).toEqual(frame(lone, same));
    expect(c.fov).toBe(46);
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
