import { Box3, InstancedMesh, Matrix4, Mesh, Raycaster, Vector3, type Material, type Object3D } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { easePose, focusOn, sideOf, turn, type Side } from '../../src/core/follow.ts';
import type { CameraPose, CourtScene, GameMatch } from '../../src/core/game.ts';
import { Crowd } from '../../src/core/render/crowd.ts';
import type { Vec3 } from '../../src/core/vec.ts';
import { GAMES } from '../../src/games/index.ts';
import { LAMPS } from '../../src/games/badminton/render/hall.ts';

const COURTS = [{ id: 'tennis', half: [5.485, 11.885], out: [8, 23.5] }, { id: 'badminton', half: [3.05, 6.7], out: [4.2, 8.4] }] as const;
const gameOf = (id: string) => GAMES.find((g) => g.id === id)!;
const sceneOf = (id: string): CourtScene => gameOf(id).createScene() as CourtScene;
const vec = (p: Vec3): Vector3 => new Vector3(p.x, p.y, p.z);

/** Round things in the way, in the surroundings as they stand for side 0. */
interface Ball { at: Vector3; r: number }
function balls(o: InstancedMesh, up: number, r: number, sized = true): Ball[] {
  o.updateWorldMatrix(true, false);
  return Array.from({ length: o.count }, (_, i) => {
    const m = new Matrix4();
    o.getMatrixAt(i, m);
    m.premultiply(o.matrixWorld);
    const size = sized ? m.getMaxScaleOnAxis() : 1;
    return { at: new Vector3().setFromMatrixPosition(m).add(new Vector3(0, up * size, 0)), r: r * size };
  });
}
function find(root: Object3D, name: string): InstancedMesh[] {
  const all: InstancedMesh[] = [];
  root.traverse((o) => { if (o instanceof InstancedMesh && (o.name === name || o.parent?.name === name)) all.push(o); });
  return all;
}
const crowdOf = (s: CourtScene): InstancedMesh => find(s.surroundings, 'crowd')[0]!;

/** Every match seen by all its cameras, as if each side were in front. */
function watch(scene: CourtScene, m: GameMatch, seconds: number, see: (eye: Vec3, ball: Vec3) => void): void {
  const poses = new Map<string, CameraPose>();
  for (let i = 0; i < 30 * seconds && m.view.winner === null; i++) {
    m.step(1 / 30);
    const { view } = m;
    for (const side of [0, 1] as Side[]) {
      const pair = view.players.filter((p) => sideOf(p.slot) === side).length > 1;
      const at = focusOn(view, side);
      for (const [name, target] of [['solo', scene.cameras.solo(at)], ['half', scene.cameras.half[pair ? 'two' : 'one'](at)], ['tv', scene.cameras.broadcast]] as const) {
        const key = `${name}${side}`;
        const pose = poses.has(key) ? easePose(poses.get(key)!, target, 1 / 30) : target;
        poses.set(key, pose);
        if (view.ball && view.phase === 'rally') see(pose.pos, turn(view.ball, side));
      }
    }
  }
}

describe.each(COURTS)('around the $id court', ({ id, half, out }) => {
  const scene = sceneOf(id);
  scene.root.updateMatrixWorld(true);

  it('nobody who may clap in a rally sits behind the ball, in any picture', () => {
    const mesh = crowdOf(scene);
    const who = mesh.geometry.getAttribute('who');
    const all = balls(mesh, 0.45, 0.42, false);
    const free = all.filter((_, i) => who.getW(i) === 0);
    expect(free.length).toBeGreaterThan(60);
    expect(all.length - free.length).toBeGreaterThan(40);
    let [seen, behind, still] = [0, 0, 0];
    for (const [mode, seed] of [['singles', 1], ['singles', 2], ['doubles', 3], ['doubles', 4]] as const) {
      const m = gameOf(id).createMatch({ mode, length: gameOf(id).defaultLength, controllers: {}, difficulty: 'hard', seed });
      watch(scene, m, 60, (eye, ball) => {
        seen++;
        const from = vec(eye);
        const way = vec(ball).sub(from);
        const far = way.length();
        way.normalize();
        const covers = ({ at, r }: Ball): boolean => {
          const off = at.clone().sub(from);
          const along = off.dot(way);
          return along > far && off.addScaledVector(way, -along).length() < r;
        };
        behind += Number(free.some(covers));
        if (seen % 50 === 0) still += Number(all.some(covers));
      });
    }
    expect(seen).toBeGreaterThan(10_000);
    expect(behind).toBe(0);
    expect(still).toBeGreaterThan(5); // there are people behind it, who keep still
  }, 30_000);

  it('has nothing between a camera and the court, up to 3 m above it', () => {
    const things = [
      ...balls(crowdOf(scene), 0.6, 0.8, false),
      ...find(scene.surroundings, 'grove').flatMap((o) => {
        o.geometry.computeBoundingBox();
        const tree = o.geometry.boundingBox!.max.y > 3;
        return tree ? balls(o, 3.4, 2.6) : balls(o, 0.4, 1);
      }),
      ...find(scene.surroundings, 'flag').flatMap((o) => balls(o, -0.4, 1.4)),
      ...(id === 'badminton' ? Array.from({ length: 40 }, (_, i) => [-1, 1].map((s): Ball => ({ at: new Vector3(s * LAMPS.x, LAMPS.y, -17 + i * 0.5), r: 0.4 }))).flat() : []),
    ];
    expect(things.length).toBeGreaterThan(200);
    const eyes: Vec3[] = [scene.cameras.broadcast.pos];
    for (const x of [-half[0], 0, half[0]]) for (const z of [half[1] * 0.3, half[1], out[1]]) {
      const at = { x, y: 0, z };
      eyes.push(scene.cameras.solo(at).pos, scene.cameras.half.one(at).pos, scene.cameras.half.two(at).pos);
    }
    for (const eye of eyes) for (let x = -1; x <= 1; x += 0.25) for (let z = -1; z <= 1; z += 0.25) for (const y of [0, 1.5, 3]) {
      const from = vec(eye);
      const way = new Vector3(x * (half[0] + 0.6), y, z * (half[1] + 0.6)).sub(from);
      const far = way.length();
      way.normalize();
      const bad = things.find(({ at, r }) => {
        const off = at.clone().sub(from);
        const along = off.dot(way);
        return along > -r && along < far && off.addScaledVector(way, -along).length() < r;
      });
      if (bad) throw new Error(`${JSON.stringify(bad)} between ${JSON.stringify(eye)} and ${x}, ${y}, ${z}`);
    }
  });

  it('has no chair, bench, arch or board there either, seen from both sides', () => {
    const s = sceneOf(id);
    const solid: Object3D[] = [];
    const around = [s.surroundings, s.root.getObjectByName('umpire')].filter((o) => o !== undefined);
    for (const o of around) o.traverse((x) => { if (x instanceof Mesh && !['crowd', 'grove'].some((n) => x.name === n || x.parent?.name === n) && x.geometry.type !== 'SphereGeometry') solid.push(x); });
    s.root.getObjectByName('umpire')?.traverse((x) => { if (x instanceof Mesh && x.geometry.type === 'SphereGeometry') solid.push(x); });
    const ray = new Raycaster();
    for (const side of [0, 1] as Side[]) {
      s.surroundings.rotation.y = side * Math.PI;
      s.root.updateMatrixWorld(true);
      const eyes = [s.cameras.broadcast.pos, ...[-half[0], half[0]].flatMap((x) => [half[1], out[1]].flatMap((z) => [s.cameras.solo({ x, y: 0, z }).pos, s.cameras.half.two({ x, y: 0, z }).pos]))];
      for (const eye of eyes) for (const x of [-1, 0, 1]) for (const z of [-1, 0, 1]) for (const y of [0.05, 3]) {
        const from = vec(turn(eye, side));
        const way = new Vector3(x * (half[0] + 0.5), y, z * (half[1] + 0.5)).sub(from);
        ray.set(from, way.clone().normalize());
        ray.far = way.length();
        expect(ray.intersectObjects(solid, false).map((h) => h.object.name || h.object.type), JSON.stringify([side, eye, x, y, z])).toEqual([]);
      }
    }
  }, 20_000);

  it('is drawn in few calls', () => {
    let calls = 0;
    scene.root.traverse((o) => { if (o instanceof Mesh) calls += (Array.isArray(o.material) ? o.material.length : 1) + Number(o.castShadow); });
    expect(calls).toBeLessThan(130); // players come on top of it, some 20 each
  });

  it('moves no leaf, wave, boat or flag when less motion is asked for', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    const s = sceneOf(id);
    const m = gameOf(id).createMatch({ mode: 'singles', length: gameOf(id).defaultLength, controllers: {}, difficulty: 'easy', seed: 1 });
    const moving = ['flag', 'boats'].flatMap((name) => find(s.surroundings, name));
    const told: { value: number }[] = [];
    s.surroundings.traverse((o) => {
      if (!(o instanceof Mesh) || (o.name !== 'sea' && o.parent?.name !== 'grove')) return;
      const shader = { uniforms: {} as Record<string, { value: number }>, vertexShader: '', fragmentShader: '' };
      (o.material as Material).onBeforeCompile(shader as never, undefined as never);
      told.push(...['wind', 'time'].flatMap((k) => shader.uniforms[k] ?? []));
    });
    expect(moving).toHaveLength(id === 'tennis' ? 4 : 0);
    expect(told.length).toBeGreaterThan(3);
    const shape = (): number[] => moving.flatMap((o) => [...o.geometry.getAttribute('position').array, ...o.instanceMatrix.array]).concat(told.map((u) => u.value));
    s.update(m.view.scene, 1 / 60);
    const before = shape();
    for (let i = 0; i < 90; i++) s.update(m.view.scene, 1 / 60);
    expect(shape()).toEqual(before);
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    s.update(m.view.scene, 1 / 60);
    expect(shape()).not.toEqual(before);
  });
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  it('has people who feel one thing after each point of a real match, and are glad at its end', () => {
    const s = sceneOf(id);
    const felt = { cheer: 0, clap: 0, sigh: 0 };
    for (const k of ['cheer', 'clap', 'sigh'] as const) vi.spyOn(Crowd.prototype, k).mockImplementation(() => { felt[k]++; });
    const all = (): number => felt.cheer + felt.clap + felt.sigh;
    let points = 0;
    for (const seed of [1, 2, 3, 4]) {
      const m = gameOf(id).createMatch({ mode: 'singles', length: gameOf(id).defaultLength, controllers: {}, difficulty: 'normal', seed });
      s.cut();
      for (let i = 0; i < 30 * 900 && m.view.winner === null; i++) {
        for (const e of m.step(1 / 30)) {
          const before = all();
          s.onEvent(e);
          const more = all() - before;
          if (e.type === 'point' || e.type === 'match') expect(more).toBe(1);
          else if (e.type !== 'hit') expect(more).toBe(0);
          points += Number(e.type === 'point');
        }
        s.update(m.view.scene, 1 / 30);
      }
      expect(m.view.winner).not.toBeNull();
    }
    expect(points).toBeGreaterThan(30);
    expect(Math.min(felt.cheer, felt.clap, felt.sigh)).toBeGreaterThan(0);
  }, 30_000);
});

describe('the badminton hall', () => {
  const s = sceneOf('badminton');
  s.root.updateMatrixWorld(true);
  const up = (x: number, y: number, z: number, what: Object3D[]): number | undefined => new Raycaster(new Vector3(x, y, z), new Vector3(0, 1, 0)).intersectObjects(what, false)[0]?.point.y;
  const all: Mesh[] = [];
  s.surroundings.traverse((o) => { if (o instanceof Mesh) all.push(o); });

  it('has arches that are seen from below, with the roof on them, and lamps that hang from it', () => {
    const arches = all.find((o): o is InstancedMesh => o instanceof InstancedMesh && o.name === 'arches')!;
    const roof = all.find((o) => o.name === 'roof')!;
    const rods = all.find((o): o is InstancedMesh => o instanceof InstancedMesh && o.name === 'rods')!;
    const m = new Matrix4();
    arches.getMatrixAt(2, m);
    const z = new Vector3().setFromMatrixPosition(m).z;
    for (const x of [-10, -LAMPS.x, 0.1, 3, LAMPS.x, 10]) {
      const [arch, top] = [up(x, 1, z, [arches])!, up(x, 1, z, [roof])!];
      expect(arch).toBeLessThan(top);
      expect(top - arch).toBeLessThan(1);
    }
    for (let i = 0; i < rods.count; i++) {
      rods.getMatrixAt(i, m);
      const [at, size] = [new Vector3().setFromMatrixPosition(m), new Vector3().setFromMatrixScale(m)];
      expect(at.y - size.y / 2).toBeLessThan(LAMPS.y + 0.1);
      expect(at.y + size.y / 2).toBeGreaterThan(up(at.x, 1, at.z, [roof])!);
    }
  });
});

it('the sea begins at the quay, and has every boat on it', () => {
  const s = sceneOf('tennis');
  s.root.updateMatrixWorld(true);
  const sea = s.surroundings.getObjectByName('sea') as Mesh;
  const box = new Box3().setFromObject(sea);
  const quay = Math.min(...(() => { const z: number[] = []; s.surroundings.traverse((o) => { if (o.name === 'quay') z.push(new Box3().setFromObject(o).min.z); }); return z; })());
  expect(quay).toBeLessThan(box.max.z);
  expect([box.min.x, box.max.x].map(Math.abs).every((x) => x > 100)).toBe(true);
  for (const b of balls(find(s.surroundings, 'boats')[0]!, 0, 1)) {
    expect(Math.abs(b.at.x)).toBeLessThan(box.max.x);
    expect(b.at.z).toBeLessThan(quay - 5);
    expect(b.at.z).toBeGreaterThan(-57);
  }
});
