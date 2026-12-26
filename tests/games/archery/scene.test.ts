import { Color, Light as ThreeLight, Mesh, MeshBasicMaterial, PerspectiveCamera, Points, Vector3, type BufferAttribute, type InstancedMesh, type Object3D } from 'three';
import { describe, expect, it } from 'vitest';
import type { CameraPose, OwnScene } from '../../../src/core/game.ts';
import { disposeTree } from '../../../src/core/render/dispose.ts';
import { rightAim } from '../../../src/games/archery/ai.ts';
import { balloonAt, centreAt, course, RADIUS } from '../../../src/games/archery/course.ts';
import { ArcheryMatch, type ArcheryView } from '../../../src/games/archery/match.ts';
import { ArrowMesh, Bow, GOLD } from '../../../src/games/archery/render/bow.ts';
import { CLOTH, Flags, POLES } from '../../../src/games/archery/render/flags.ts';
import { ROW } from '../../../src/games/archery/render/lanterns.ts';
import { lightAt } from '../../../src/games/archery/render/light.ts';
import { Range } from '../../../src/games/archery/render/range.ts';
import { createArcheryScene } from '../../../src/games/archery/render/scene.ts';
import { ArrowTrail } from '../../../src/games/archery/render/trail.ts';
import { bestShot, PLAIN, seedOf } from './play.ts';

const match = (o: { length?: number; seed?: number; ai?: boolean } = {}): ArcheryMatch =>
  new ArcheryMatch({ mode: 'singles', length: o.length ?? 3, controllers: { 0: o.ai ? 'ai' : 'human', 2: 'human' }, difficulty: 'normal', seed: o.seed ?? PLAIN });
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

  it.each([[0, 30], [0, 60], [1, 60], [2, 60], [3, 60], [3, 144]])('stays behind the arrow and has it in the picture, at target %i and %i fps', (target, fps) => {
    for (const ai of [false, true]) {
      const scene = createArcheryScene();
      const m = match({ length: 4, ai });
      while (view(m).target < target || view(m).human === ai) {
        if (view(m).human && view(m).phase === 'aim') shoot(m);
        frame(scene, m, fps);
      }
      if (!ai) {
        m.input(view(m).slot, { kind: 'draw', pull: 1, yaw: 0, pitch: 0 });
        for (let i = 0; i < fps; i++) frame(scene, m, fps);
        shoot(m);
      }
      while (view(m).phase !== 'show') {
        const c = frame(scene, m, fps);
        const { flying } = view(m);
        if (!flying) continue;
        expect(-flying.pos.z).toBeGreaterThan(-c.pos.z);
        if (view(m).t > 0.1) expect(sees(c, flying.pos), `target ${target}, ${ai ? 'computer' : 'person'}, ${view(m).t} s`).toBe(true);
      }
    }
  }, 20_000); // 144 pictures a second take a while on a busy computer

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
    for (const seed of [PLAIN, seedOf(['', 'balloons', 'hedge']), seedOf(['', '', 'swing'])]) {
      const scene = createArcheryScene();
      const m = match({ length: 4, seed });
      while (view(m).phase !== 'over') {
        const c = frame(scene, m);
        const v = view(m);
        if (v.phase === 'aim') {
          expect(sees(c, v.centre), `aim, seed ${seed}, target ${v.target}: ${JSON.stringify([c, v.centre])}`).toBe(true);
          const aim = bestShot(v);
          m.input(v.slot, { kind: 'loose', pull: aim.pull, yaw: aim.yaw + (v.arrow - 1) * 0.5, pitch: aim.pitch });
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

/** The one whose turn it is shoots the middle, or `off` degrees beside it. */
function shoot(m: ArcheryMatch, off = { yaw: 0, pitch: 0 }): void {
  const v = view(m);
  const aim = bestShot(v);
  m.input(v.slot, { kind: 'loose', pull: aim.pull, yaw: aim.yaw + off.yaw, pitch: aim.pitch + off.pitch });
}
const goTo = (scene: OwnScene, m: ArcheryMatch, stop: (v: ArcheryView) => boolean, fps = 60): void => { for (let i = 0; !stop(view(m)); i++) { if (i > 5000) throw new Error('never'); frame(scene, m, fps); } };
const named = <T>(scene: OwnScene, name: string): T => scene.root.getObjectByName(name) as T;
/** How many bits fly. */
const bits = (scene: OwnScene): number => {
  const p = scene.root.children.find((o) => o instanceof Points)!.geometry.attributes.position as BufferAttribute;
  return Array.from({ length: p.count }, (_, i) => p.getY(i)).filter((y) => y > -50).length;
};

describe('the bow', () => {
  it('kicks and its string swings as the arrow leaves, and both are still again soon', () => {
    const bow = new Bow('#ffffff');
    const at = (since: number | null): [number, number] => { bow.draw(null, since); return [bow.nock.position.z, bow.nock.parent!.rotation.x]; };
    const rest = at(null);
    const swings = Array.from({ length: 60 }, (_, i) => at(i / 200));
    expect(Math.min(...swings.map(([z]) => z))).toBeLessThan(rest[0] - 0.05);
    expect(Math.max(...swings.map(([z]) => z))).toBeGreaterThan(rest[0] + 0.02);
    expect(Math.min(...swings.map(([, x]) => x))).toBeLessThan(-0.15);
    const [z, x] = at(0.8);
    expect(Math.abs(z - rest[0])).toBeLessThan(0.001);
    expect(Math.abs(x)).toBeLessThan(0.01);
    bow.draw(0.5, 0.05); // the next arrow is on the string: no kick
    expect(bow.nock.parent!.rotation.x).toBeCloseTo(0, 9);
  });

  it('sends off an arrow that bends to and fro, less and less', () => {
    const a = new ArrowMesh({ bends: true });
    const part = a.group.children[0] as Mesh;
    const at = (t: number): number => { a.bend(t); return part.morphTargetInfluences![0]!; };
    expect(at(0)).toBeGreaterThan(0.01);
    expect(at(1 / 24)).toBeLessThan(-0.01);
    expect(Math.abs(at(1.5))).toBeLessThan(0.001);
  });

  it('is seen for a moment after a person let go, then the eye goes after the arrow', () => {
    const scene = createArcheryScene();
    const m = match();
    m.input(0, { kind: 'draw', pull: 1, yaw: 0, pitch: 0 });
    for (let i = 0; i < 60; i++) frame(scene, m);
    shoot(m);
    expect(frame(scene, m).pos.z).toBeCloseTo(0, 6);
    while (view(m).t < 0.1) expect(frame(scene, m).pos.z).toBeCloseTo(0, 6);
    let c = frame(scene, m);
    for (let i = 0; i < 12; i++) c = frame(scene, m);
    expect(c.pos.z).toBeLessThan(-3);
  });
});

describe('the trail', () => {
  it.each([12, 60, 144])('ends where the arrow is, at %i fps', (fps) => {
    const scene = createArcheryScene();
    const m = match();
    frame(scene, m, fps);
    shoot(m, { yaw: 1, pitch: 0 });
    goTo(scene, m, (v) => v.phase === 'show', fps);
    frame(scene, m, fps);
    const trail = named<Mesh>(scene, 'trail');
    expect(trail.visible).toBe(true);
    const p = trail.geometry.attributes.position as BufferAttribute;
    const last = (trail.geometry.drawRange.count / 6) * 2;
    const end = new Vector3().fromBufferAttribute(p, last).add(new Vector3().fromBufferAttribute(p, last + 1)).divideScalar(2);
    const v = view(m);
    const s = v.stuck.at(-1)!;
    const yaw = (v.spec.yaw * Math.PI) / 180;
    expect(end.distanceTo(new Vector3(v.centre.x + Math.cos(yaw) * s.dx, v.centre.y + s.dy, v.centre.z + Math.sin(yaw) * s.dx))).toBeLessThan(1e-3);
  });

  it('stays faint for one\u2019s own next arrow, is gone for the next player, at the next target and after a cut', () => {
    const scene = createArcheryScene();
    const m = match();
    const trail = named<Mesh>(scene, 'trail');
    const seen = (): number => (trail.visible ? Math.max(...(trail.geometry.attributes.color!.array as Float32Array).filter((_, i) => i % 4 === 3)) : 0);
    const next = (): void => { goTo(scene, m, (v) => v.phase === 'aim'); for (let i = 0; i < 90; i++) frame(scene, m); };
    frame(scene, m);
    shoot(m);
    goTo(scene, m, (v) => v.phase === 'show');
    for (let i = 0; i < 30; i++) frame(scene, m);
    expect(seen()).toBeGreaterThan(0.7);
    next();
    expect(seen()).toBeGreaterThan(0.2);
    expect(seen()).toBeLessThan(0.4);
    for (let i = 0; i < 2; i++) { shoot(m); goTo(scene, m, (v) => v.phase === 'show'); next(); }
    expect(view(m).slot).toBe(2);
    expect(seen()).toBe(0);
    for (let i = 0; i < 3; i++) { shoot(m); goTo(scene, m, (v) => v.phase === 'show'); next(); }
    expect(view(m)).toMatchObject({ target: 1, slot: 2 }); // the same player begins there
    expect(seen()).toBe(0);
    shoot(m);
    goTo(scene, m, (v) => v.phase === 'show');
    scene.cut();
    expect(trail.visible).toBe(false);
    expect(bits(scene)).toBe(0);
  });

  it('has room for the longest flight there is', () => {
    const trail = new ArrowTrail();
    trail.start('#ffffff');
    for (let i = 0; i < 5000; i++) trail.add({ x: 0, y: 1, z: -i * 0.3 });
    trail.update(1, 1);
    expect(() => trail.face({ x: 0, y: 1.6, z: 0 }, 0.3)).not.toThrow();
    expect(trail.tip!.z).toBeCloseTo(-1499.7);
  });
});

describe('a hit', () => {
  /** How far the target tips, rad, and the bits in the air at once, after an arrow `off` beside the middle. */
  function hit(off: { yaw: number; pitch: number }): { points: number; most: number; end: number; bits: number } {
    const scene = createArcheryScene();
    const m = match();
    frame(scene, m);
    shoot(m, off);
    const rocks = named<Mesh>(scene, 'rocks');
    let [most, end, n] = [0, 0, 0];
    goTo(scene, m, (v) => v.phase === 'show');
    const { points } = view(m).result!;
    while (view(m).phase === 'show') {
      frame(scene, m);
      end = Math.abs(rocks.rotation.x);
      most = Math.max(most, end);
      n = Math.max(n, bits(scene));
    }
    return { points, most, end, bits: n };
  }

  it('rocks the target and throws up straw, more for a better ring, and a ten in gold too', () => {
    const [ten, low, miss] = [hit({ yaw: 0, pitch: 0 }), hit({ yaw: 2.6, pitch: 0 }), hit({ yaw: 5, pitch: -3 })];
    expect([ten.points, miss.points]).toEqual([10, 0]);
    expect(low.points).toBeLessThan(4);
    expect(low.points).toBeGreaterThan(0);
    expect(ten.most).toBeGreaterThan(low.most * 1.5);
    expect(low.most).toBeGreaterThan(0.005);
    for (const h of [ten, low]) expect(h.end).toBeLessThan(0.001);
    expect(miss.most).toBe(0);
    expect(ten.bits).toBeGreaterThan(low.bits + 40);
    expect(low.bits).toBeGreaterThan(3);
    expect(miss.bits).toBeGreaterThan(3); // grass
  });

  it('shakes the arrow, which comes to rest', () => {
    const scene = createArcheryScene();
    const m = match();
    frame(scene, m);
    shoot(m);
    goTo(scene, m, (v) => v.phase === 'show');
    const arrow = named<Mesh>(scene, 'rocks').children[0]!.children.filter((o) => o.children.length === 2)[0]!;
    const turns: number[] = [];
    while (view(m).phase === 'show') { frame(scene, m); turns.push(arrow.rotation.x); }
    const rest = turns.at(-1)!;
    expect(Math.max(...turns.slice(0, 12)) - Math.min(...turns.slice(0, 12))).toBeGreaterThan(0.08);
    for (const x of turns.slice(-30)) expect(x).toBeCloseTo(rest, 3);
  });

  it('throws nothing up when it is seen late, and once only', () => {
    const scene = createArcheryScene();
    const m = match();
    shoot(m);
    while (view(m).phase !== 'show' || view(m).t < 0.5) m.step(1 / 60);
    frame(scene, m);
    expect(bits(scene)).toBe(0);
  });
});

describe('the light', () => {
  it('is another one at each target, with lanterns only at night, and never another number of lights', () => {
    const scene = createArcheryScene();
    const m = match({ length: 4 });
    const seen = new Map<number, string>();
    const lights = (): number => { let n = 0; scene.root.traverseVisible((o) => { if (o instanceof ThreeLight) n++; }); return n; };
    for (let i = 0; i < 24; i++) {
      goTo(scene, m, (v) => v.phase === 'aim');
      frame(scene, m);
      const { target } = view(m);
      seen.set(target, scene.sky.background);
      let lanterns = false;
      scene.root.traverseVisible((o) => { if (o.name === 'lanterns') lanterns = true; });
      expect(lanterns).toBe(target === 3);
      expect(lights()).toBe(2);
      shoot(m);
      goTo(scene, m, (v) => v.phase === 'show');
    }
    expect(new Set(seen.values()).size).toBe(4);
    expect([15, 25, 30, 40].map((d) => lightAt(d).name)).toEqual(['morning', 'noon', 'sunset', 'night']);
  });

  it('leaves the colours of the face as they are', () => {
    const scene = createArcheryScene();
    const face = named<Mesh>(scene, 'rocks').children[0]!.children[0] as Mesh;
    expect(face.material).toBeInstanceOf(MeshBasicMaterial);
    expect((face.material as MeshBasicMaterial).toneMapped).toBe(false);
    expect(Math.min(...[15, 25, 30, 40].map((d) => lightAt(d).sky.fogNear))).toBeGreaterThan(44); // no haze before it
  });
});

describe('the wind', () => {
  const reach = (wind: number): number => {
    const flags = new Flags();
    for (let i = 0; i < 60; i++) flags.update(wind, 1 / 60);
    const p = (flags.group.children[0] as Mesh).geometry.attributes.position as BufferAttribute;
    return p.getX(9);
  };

  it('lifts the flags to the side it blows to; without any they hang', () => {
    expect(reach(4)).toBeGreaterThan(0.9);
    expect(reach(-4)).toBeLessThan(-0.9);
    for (const calm of [0, 0.3, -0.3, 0.7, -0.7]) { // seen from the front also when they hang
      expect(Math.abs(reach(calm))).toBeGreaterThan(0.3);
      expect(Math.abs(reach(calm))).toBeLessThan(0.8);
    }
    expect(reach(2)).toBeLessThan(reach(4));
  });

  it('carries leaves across the range in a gust, to its side, and none in a lull', () => {
    const range = new Range();
    const leaves = range.group.getObjectByName('leaves') as InstancedMesh;
    const at = (i: number): number => leaves.instanceMatrix.array[i * 16 + 12]!;
    const seen = (): number => Array.from({ length: leaves.count }, (_, i) => Math.hypot(...leaves.instanceMatrix.array.slice(i * 16, i * 16 + 3))).filter((s) => s > 0.5).length;
    const blow = (coming: number, sec: number): void => { for (let t = 0; t < sec; t += 1 / 60) range.update({ spec: course(1, 4)[3]!, coming } as ArcheryView, 1 / 60); };
    blow(1, 2);
    expect(seen()).toBe(0);
    blow(7, 2);
    expect(seen()).toBe(leaves.count);
    for (const [wind, way] of [[7, 1], [-7, -1]] as const) {
      const before = Array.from({ length: leaves.count }, (_, i) => at(i));
      blow(wind, 0.1);
      const went = before.map((x, i) => Math.sign(at(i) - x));
      expect(went.filter((w) => w === way).length).toBeGreaterThan(leaves.count * 0.8); // but for those that begin again at the other side
    }
    blow(2.5, 2);
    expect(seen()).toBeGreaterThan(2);
    expect(seen()).toBeLessThan(leaves.count / 2);
  });

  it('moves nothing that stands in the way of a target', () => {
    const range = new Range();
    // Flags, blown towards the middle, and the lanterns: how far to the side, and how far off.
    const flags = POLES.z.map((z) => [POLES.side - CLOTH.long, -z] as const);
    const things = [...flags, ...Array.from({ length: ROW.step * (ROW.poles - 1) + 1 }, (_, i) => [ROW.side - 0.2, i - ROW.first] as const)];
    for (let seed = 0; seed < 200; seed++) {
      for (const t of course(seed, 4)) for (let clock = 0; clock < 12; clock++) {
        const c = centreAt(t, clock);
        const edge = (Math.abs(c.x) + RADIUS * 1.07) / -c.z;
        for (const [x, far] of things) if (far < -c.z + 1) expect(x / far, `${far} m off, target at ${t.dist} m`).toBeGreaterThan(edge);
      }
    }
    const grass = range.group.getObjectByName('grass') as InstancedMesh;
    const high = Array.from({ length: grass.count }, (_, i) => grass.instanceMatrix.array[i * 16 + 5]!); // the tuft's scale up
    expect(Math.max(...high)).toBeLessThan(1.5 - RADIUS);
  });
});

describe('the scene', () => {
  it.each([[['', 'balloons', 'hedge']], [['', '', 'swing']]] as const)('draws a whole game between computers, with few enough meshes, and is taken down after it: %j', (kinds) => {
    const scene = createArcheryScene();
    const m = new ArcheryMatch({ mode: 'doubles', length: 4, controllers: {}, difficulty: 'easy', seed: seedOf(kinds) });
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
    expect(scene.sound({ type: 'fx', name: 'pop' })).toBe('pop');
    expect(scene.sound({ type: 'fx', name: 'rustle' })).toBe('rustle');
    expect(scene.sound({ type: 'toast', text: '7 points' })).toBeNull();
  });
});

describe('what stands there', () => {
  /** A game at that target, seen from its first moment there on. */
  function at(target: number, kinds: Parameters<typeof seedOf>[0]): { scene: OwnScene; m: ArcheryMatch } {
    const [scene, m] = [createArcheryScene(), match({ seed: seedOf(kinds) })];
    while (view(m).target < target) { if (view(m).phase === 'aim') m.input(view(m).slot, { kind: 'loose', pull: 1, yaw: 30, pitch: 0 }); m.step(1 / 60); }
    frame(scene, m);
    return { scene, m };
  }
  const shown = (scene: OwnScene, name: string): number => { let n = 0; scene.root.traverseVisible((o) => { if (o.name === name) n++; }); return n; };

  it.each([
    [0, [''], {}], [1, ['', 'still'], {}], [1, ['', 'balloons'], { balloons: 1 }], [2, ['', '', 'slide'], {}], [2, ['', '', 'swing'], { frame: 1 }], [2, ['', '', 'hedge'], { hedge: 1 }],
  ] as const)('is drawn at target %i for %j', (target, kinds, want) => {
    const { scene } = at(target, kinds);
    const seen = Object.fromEntries(['balloons', 'frame', 'hedge'].map((n) => [n, shown(scene, n)]));
    expect(seen).toEqual({ balloons: 0, frame: 0, hedge: 0, ...want });
    expect(shown(scene, 'rocks')).toBe('balloons' in want ? 0 : 1);
  });

  it('a popped balloon is gone in a burst of its colour, and back for the next player', () => {
    const { scene, m } = at(1, ['', 'balloons']);
    expect(shown(scene, 'balloon')).toBe(5);
    shoot(m);
    goTo(scene, m, (v) => v.phase === 'show');
    frame(scene, m);
    expect(shown(scene, 'balloon')).toBe(4);
    expect(bits(scene)).toBeGreaterThan(40);
    const { slot } = view(m);
    goTo(scene, m, (v) => { if (v.phase === 'aim' && v.slot === slot) shoot(m); return v.slot !== slot; });
    frame(scene, m);
    expect(shown(scene, 'balloon')).toBe(5);
  });

  it('the camera goes over the hedge to the target, and stops before it with an arrow that does', () => {
    const { scene, m } = at(2, ['', '', 'hedge']);
    const fly = (): CameraPose[] => { const all: CameraPose[] = []; while (view(m).phase !== 'aim') all.push(frame(scene, m)); return all.slice(0, -1); };
    shoot(m);
    m.step(1 / 60);
    const over = fly();
    const near = over.filter((c) => Math.abs(Math.hypot(c.pos.x, c.pos.z) - 15) < 1.5);
    expect(near.length).toBeGreaterThan(0);
    for (const c of near) expect(c.pos.y).toBeGreaterThan(2.3);
    expect(Math.hypot(over.at(-1)!.pos.x, over.at(-1)!.pos.z)).toBeGreaterThan(22);
    m.input(view(m).slot, { kind: 'loose', pull: 1, yaw: view(m).spec.yaw, pitch: 0 });
    frame(scene, m);
    const into = fly();
    const lost = view(m).lost.at(-1)!;
    for (const c of into) expect(Math.hypot(c.pos.x, c.pos.z)).toBeLessThan(14);
    expect(sees(into.at(-1)!, lost.pos)).toBe(true);
  });

  it('a gauge beside the sight tells the pull, only at the hedge', () => {
    for (const [kinds, want] of [[['', '', 'hedge'], 1], [['', '', 'slide'], 0]] as const) {
      const { scene, m } = at(2, kinds);
      m.input(view(m).slot, { kind: 'draw', pull: 0.5, yaw: 0, pitch: 0 });
      for (let i = 0; i < 60; i++) frame(scene, m);
      expect(shown(scene, 'sight')).toBe(1);
      expect(shown(scene, 'gauge')).toBe(want);
    }
  });

  /** Where a point of something drawn is in the range. */
  const placed = (scene: OwnScene, o: Object3D, p = new Vector3()): Vector3 => { scene.root.updateMatrixWorld(true); return o.localToWorld(p); };

  it('the pinwheel over the hedge is seen by the archer, right above the middle, and stands straight in the wind', () => {
    const { scene, m } = at(2, ['', '', 'hedge']);
    for (let i = 0; i < 300; i++) frame(scene, m);
    expect(Math.abs(view(m).coming)).toBeGreaterThan(0.5);
    const wheel = named<Object3D>(scene, 'wheel');
    const [mid, { centre }] = [placed(scene, wheel), view(m)];
    expect(wheel.parent!.rotation.z).toBe(0);
    expect(Math.hypot(mid.x - centre.x, mid.z - centre.z)).toBeLessThan(0.5);
    expect(Math.abs(mid.x / mid.z - centre.x / centre.z)).toBeLessThan(0.002); // as the archer sees it
    // Its lowest blade is seen over the far edge of the hedge.
    expect(1.6 + (mid.y - 0.5 - 1.6) * (15.4 / -mid.z)).toBeGreaterThan(2.05);
  });

  it('the hedge is drawn where it stops arrows', () => {
    const { scene, m } = at(2, ['', '', 'hedge']);
    const { yaw } = view(m).spec;
    const hedge = named<Object3D>(scene, 'hedge');
    const [sin, cos] = [Math.sin((yaw * Math.PI) / 180), Math.cos((yaw * Math.PI) / 180)];
    for (const x of [-5, 0, 5]) {
      const p = placed(scene, hedge, new Vector3(x, 0, 0));
      expect(p.distanceTo(new Vector3(sin * 15 + cos * x, 0, -cos * 15 + sin * x))).toBeLessThan(1e-6);
    }
  });

  it('balloons are drawn where they are hit, also in a gust', () => {
    const { scene, m } = at(1, ['', 'balloons']);
    goTo(scene, m, (v) => Math.abs(v.wind) > 1.8);
    const { spec, clock, wind } = view(m);
    const drawnAt: Object3D[] = [];
    scene.root.traverseVisible((o) => { if (o.name === 'balloon') drawnAt.push(o); });
    drawnAt.forEach((o, i) => { const p = balloonAt(spec, i, clock, wind); expect(placed(scene, o).distanceTo(new Vector3(p.x, p.y, p.z))).toBeLessThan(1e-6); });
    expect(drawnAt).toHaveLength(5);
  });

  it('the swinging target hangs on its ropes, and a hit pushes it away from the archer', () => {
    const { scene, m } = at(2, ['', '', 'swing']);
    for (let i = 0; i < 80; i++) frame(scene, m);
    const ropes: Object3D[] = [];
    scene.root.traverseVisible((o) => { if (o.name === 'rope') ropes.push(o); });
    expect(ropes).toHaveLength(2);
    const { centre } = view(m);
    const mid = ropes.map((o) => placed(scene, o, new Vector3(0, -1, 0))).reduce((a, b) => a.add(b)).divideScalar(2);
    expect(mid.distanceTo(new Vector3(centre.x, centre.y, centre.z))).toBeLessThan(0.12); // just behind it
    shoot(m);
    goTo(scene, m, (v) => v.phase === 'show');
    let most = 0;
    for (let i = 0; i < 12; i++) { frame(scene, m); most = Math.max(most, named<Object3D>(scene, 'rocks').rotation.x); }
    expect(most).toBeGreaterThan(0.01); // about the beam above it
  });

  it('nothing of the match before is left in the picture of the next one', () => {
    const { scene, m } = at(0, ['']);
    shoot(m);
    goTo(scene, m, (v) => v.phase === 'aim' && v.arrow === 1);
    for (let i = 0; i < 90; i++) frame(scene, m);
    expect(named<Mesh>(scene, 'trail').visible).toBe(true);
    const next = match({ seed: seedOf([''], 50) });
    for (let i = 0; i < 30; i++) { frame(scene, next); expect(named<Mesh>(scene, 'trail').visible).toBe(false); }
  });

  it('the golden arrow is gold on the string, in the air, in its trail and in the target', () => {
    const { scene, m } = at(2, ['', '', 'slide']);
    const gold = new Color(GOLD).getHex();
    const count = (): number => { let n = 0; scene.root.traverseVisible((o) => { if (o instanceof Mesh && (o.material as MeshBasicMaterial).color?.getHex() === gold) n++; }); return n; };
    expect(view(m).golden).toBe(false);
    expect(count()).toBe(0);
    for (let i = 0; i < 2; i++) { shoot(m); goTo(scene, m, (v) => v.phase === 'show'); goTo(scene, m, (v) => v.phase === 'aim'); }
    expect(view(m).golden).toBe(true);
    m.input(view(m).slot, { kind: 'draw', pull: 0.8, yaw: 0, pitch: 0 });
    for (let i = 0; i < 40; i++) frame(scene, m);
    expect(count()).toBeGreaterThan(0);
    shoot(m);
    frame(scene, m);
    expect(count()).toBeGreaterThan(1);
    while (view(m).t < 0.3) frame(scene, m);
    const color = named<Mesh>(scene, 'trail').geometry.attributes.color as BufferAttribute;
    const want = new Color(GOLD).lerp(new Color('#ffffff'), 0.5);
    expect([color.getX(0), color.getY(0), color.getZ(0)].map((c, i) => c - want.toArray()[i]!).every((d) => Math.abs(d) < 0.01)).toBe(true);
    goTo(scene, m, (v) => v.phase === 'show');
    frame(scene, m);
    expect(view(m).stuck.at(-1)!.golden).toBe(true);
    expect(count()).toBeGreaterThan(0);
  });
});
