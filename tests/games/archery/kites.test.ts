import { InstancedMesh, Mesh, Raycaster, Vector3, type Object3D } from 'three';
import { describe, expect, it } from 'vitest';
import type { GameConfig, GameEvent } from '../../../src/core/game.ts';
import type { Vec3 } from '../../../src/core/vec.ts';
import { centreAt, course } from '../../../src/games/archery/course.ts';
import { EYE, reach, type Aim } from '../../../src/games/archery/flight.ts';
import { hitsKite, KITE_RADIUS, kitesOf, PLACES } from '../../../src/games/archery/kites.ts';
import { ArcheryMatch, type ArcheryView } from '../../../src/games/archery/match.ts';
import { outcome } from '../../../src/games/archery/outcome.ts';
import { airOf } from '../../../src/games/archery/wind.ts';
import { Range } from '../../../src/games/archery/render/range.ts';
import { createArcheryScene } from '../../../src/games/archery/render/scene.ts';

const DEG = 180 / Math.PI;
const DT = 1 / 60;
/** The aim that puts an arrow in the middle of a kite. */
function aimAt(k: Vec3, wind: number): Aim {
  const [yaw, dist] = [Math.atan2(k.x, -k.z) * DEG, Math.hypot(k.x, k.z)];
  const aim = { yaw, pitch: Math.atan2(k.y - EYE, dist) * DEG + 6 };
  for (let i = 0; i < 12; i++) {
    const { pos } = reach({ aim, pull: 1, wind }, yaw, dist)!;
    aim.pitch += ((k.y - pos.y) / dist) * DEG;
    aim.yaw += (yaw - Math.atan2(pos.x, -pos.z) * DEG);
  }
  return aim;
}
const match = (o: Partial<GameConfig> = {}): ArcheryMatch =>
  new ArcheryMatch({ mode: 'singles', length: 4, controllers: { 0: 'human', 2: 'human' }, difficulty: 'normal', seed: 1, ...o });
const view = (m: ArcheryMatch): ArcheryView => m.view.scene as ArcheryView;
function until(m: ArcheryMatch, phase: ArcheryView['phase']): GameEvent[] {
  const events: GameEvent[] = [];
  for (let t = 0; view(m).phase !== phase; t += DT) {
    if (t > 30) throw new Error(`still ${view(m).phase}`);
    events.push(...m.step(DT));
  }
  return events;
}
function shootAt(m: ArcheryMatch, aim: Aim): GameEvent[] {
  until(m, 'aim');
  m.input(view(m).slot, { kind: 'loose', pull: 1, ...aim });
  return until(m, 'show');
}

describe('where the kites hide', () => {
  it('is the same for a seed, another place at each target, and not the same in every match', () => {
    const targets = course(5, 4);
    expect(kitesOf(5, targets)).toEqual(kitesOf(5, targets));
    const seen = new Set<string>();
    for (let seed = 0; seed < 200; seed++) {
      const places = kitesOf(seed, course(seed, 4)).map((k) => JSON.stringify(k));
      expect(new Set(places).size).toBe(4);
      for (const p of places) seen.add(p);
    }
    expect(seen.size).toBe(PLACES.length);
  });

  it('can be hit at every place in any wind, and only close by', () => {
    for (const k of PLACES) for (const wind of [-5, 0, 5]) {
      const aim = aimAt(k, wind);
      const dist = Math.hypot(k.x, k.z);
      const by = (m: number): Aim => ({ yaw: aim.yaw + (m / dist) * DEG, pitch: aim.pitch });
      const at = JSON.stringify([k, wind]);
      expect(hitsKite({ aim, pull: 1, wind }, k), at).toBeGreaterThan(0.4);
      expect(hitsKite({ aim: by(KITE_RADIUS * 0.8), pull: 1, wind }, k), at).not.toBeNull();
      expect(hitsKite({ aim: by(KITE_RADIUS * 1.2), pull: 1, wind }, k), at).toBeNull();
    }
  });

  it('is never on the way to the target', () => {
    for (let seed = 0; seed < 300; seed++) {
      const targets = course(seed, 4);
      const airs = airOf(seed, targets);
      kitesOf(seed, targets).forEach((k, i) => {
        for (const wind of [0, 7, -7]) for (const clock of [0, 3, 9]) expect(outcome({ aim: aimAt(k, wind), pull: 1, wind }, targets[i]!, { clock, since: clock, air: airs[i]! }, [], null).what, `seed ${seed}, target ${i}`).toBe('ground');
      });
    }
  });

  it('can be seen from the archer\u2019s eyes, past everything that is drawn', () => {
    const scene = createArcheryScene();
    const ray = new Raycaster();
    const eye = new Vector3(0, EYE, 0);
    const isKite = (o: Object3D | null): boolean => o !== null && (o.name === 'kite' || isKite(o.parent));
    for (let seed = 0; seed < 40; seed++) {
      const m = match({ seed, controllers: { 0: 'human' }, slots: [0], mode: 'doubles' });
      while (view(m).phase !== 'over') {
        const { kite, arrow } = view(m);
        if (arrow === 0) {
          scene.update(m.view.scene, DT);
          scene.root.updateMatrixWorld(true);
          ray.set(eye, new Vector3(kite!.pos.x, kite!.pos.y, kite!.pos.z).sub(eye).normalize());
          const things: Object3D[] = [];
          scene.root.traverseVisible((o) => { if (o instanceof Mesh) { if (o instanceof InstancedMesh) o.computeBoundingSphere(); things.push(o); } });
          const first = ray.intersectObjects(things, false).find((h) => h.distance > 4); // past the archer's own head and bow
          expect(isKite(first!.object), `seed ${seed}, target ${view(m).target}, ${JSON.stringify(kite!.pos)}: ${first!.object.type} at ${first!.distance}`).toBe(true);
        }
        shootAt(m, { yaw: 0, pitch: -60 });
        for (let was = view(m).phase; view(m).phase === was;) m.step(DT);
      }
    }
  }, 20_000);
});

it('no tree, bush or stand covers any part of a kite, wherever it hides, and those in the trees have leaves behind them', () => {
  const { group } = new Range();
  group.updateMatrixWorld(true);
  const things: InstancedMesh[] = [];
  group.traverse((o) => { if (o instanceof InstancedMesh && (o.parent?.name === 'grove' || o.name === 'crowd' || o.name === 'steps')) { o.computeBoundingSphere(); things.push(o); } });
  expect(things).toHaveLength(6);
  const eye = new Vector3(0, EYE, 0);
  const ray = new Raycaster();
  for (const k of PLACES) {
    for (const [x, y] of [[0, 0], [0, 0.34], [0.3, 0.06], [-0.3, 0.06], [0, -0.46]] as const) {
      const at = new Vector3(k.x + x, k.y + y, k.z);
      ray.set(eye, at.clone().sub(eye).normalize());
      const hits = ray.intersectObjects(things, false).map((h) => h.distance);
      const far = at.distanceTo(eye);
      expect(hits.filter((d) => d < far + 0.1), JSON.stringify(k)).toEqual([]);
      if (k.z < -60 && k.y > 7.5 && y >= 0) expect(hits.length, JSON.stringify(k)).toBeGreaterThan(0);
    }
  }
});

describe('a kite', () => {
  it('is worth ten points once, and is gone after that for everyone', () => {
    const m = match();
    const { pos, hit } = view(m).kite!;
    expect(hit).toBeNull();
    const aim = aimAt(pos, 0);
    m.input(0, { kind: 'loose', pull: 1, ...aim });
    expect(view(m).flying!.to).toBe('kite');
    const events = until(m, 'show');
    expect(events).toContainEqual({ type: 'toast', text: 'KITE! 10 points' });
    expect(events).toContainEqual({ type: 'buzz', slot: 0, kind: 'ten', quality: 'perfect' });
    expect(view(m)).toMatchObject({ result: { points: 10, kite: true, stuck: false }, stuck: [], lost: [] });
    for (let i = 0; i < 30; i++) m.step(DT);
    expect(view(m).kite!.hit).toBeGreaterThan(0.4);
    until(m, 'aim');
    expect(view(m).kite).toBeNull();
    expect(shootAt(m, aim)).toContainEqual({ type: 'toast', text: 'Miss' });
    shootAt(m, aim);
    expect(shootAt(m, aim)).toContainEqual({ type: 'toast', text: 'Miss' });
    expect(view(m).slot).toBe(2);
    expect(view(m).scores.get(0)![0]).toEqual([10, 0, 0]);
  });

  it('is not spoken of before, and another one waits at the next target', () => {
    const m = match();
    const first = view(m).kite!.pos;
    const said: string[] = [];
    while (view(m).target === 0) {
      for (const e of shootAt(m, { yaw: 0, pitch: -60 })) if (e.type === 'toast') said.push(e.text);
      until(m, 'aim');
    }
    expect(said.join()).not.toMatch(/kite/i);
    expect(view(m).kite!.pos).not.toEqual(first);
  });

  it('counts as one of three tens in a row', () => {
    const m = match();
    const { spec, kite } = view(m);
    const mid = centreAt(spec, 0);
    const straight = { yaw: Math.atan2(mid.x, -mid.z) * DEG, pitch: Math.atan2(mid.y - EYE, spec.dist) * DEG };
    shootAt(m, aimAt(kite!.pos, 0));
    shootAt(m, straight);
    expect(shootAt(m, straight)).toContainEqual({ type: 'toast', text: 'THREE IN A ROW!' });
  });

  it('fills the picture as the arrow hits it, and falls out of its place', () => {
    const scene = createArcheryScene();
    const m = match();
    const { pos } = view(m).kite!;
    m.input(0, { kind: 'loose', pull: 1, ...aimAt(pos, 0) });
    const step = (): ReturnType<typeof scene.camera> => { m.step(DT); scene.update(m.view.scene, DT); return scene.camera(m.view.scene, DT); };
    while (view(m).phase !== 'show') step();
    let c = step();
    for (let i = 0; i < 40; i++) c = step();
    const [at, look, to] = [c.pos, c.look, pos].map((p) => new Vector3(p.x, p.y, p.z)) as [Vector3, Vector3, Vector3];
    expect(at.distanceTo(to)).toBeLessThan(10);
    expect(look.sub(at).angleTo(to.sub(at)) * DEG).toBeLessThan(12);
    const drawn = scene.root.getObjectByName('kite')!;
    expect(drawn.visible).toBe(true);
    expect(drawn.position.y).toBeLessThan(pos.y - 0.3);
    until(m, 'aim');
    scene.update(m.view.scene, DT);
    expect(drawn.visible).toBe(false);
  });
});
