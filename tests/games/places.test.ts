import { CircleGeometry, Matrix4, Mesh, MeshBasicMaterial, Vector3, type InstancedMesh, type Object3D } from 'three';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { OwnScene } from '../../src/core/game.ts';
import type { Crowd } from '../../src/core/render/crowd.ts';
import { createRng } from '../../src/core/rng.ts';
import { centreAt, course, RADIUS } from '../../src/games/archery/course.ts';
import { ArcheryMatch, type ArcheryView } from '../../src/games/archery/match.ts';
import { Butterflies } from '../../src/games/archery/render/butterflies.ts';
import { plants, Range } from '../../src/games/archery/render/range.ts';
import { createArcheryScene } from '../../src/games/archery/render/scene.ts';
import { TargetMesh } from '../../src/games/archery/render/target.ts';
import { loadPhysics } from '../../src/games/bowling/lane.ts';
import { BowlingMatch, type BowlingView } from '../../src/games/bowling/match.ts';
import { Guests, TABLES } from '../../src/games/bowling/render/guests.ts';
import { createBowlingScene } from '../../src/games/bowling/render/scene.ts';
import { SwordMatch, type SwordView } from '../../src/games/sword/match.ts';
import { Deck } from '../../src/games/sword/render/deck.ts';
import { Boats, Gulls, OPEN } from '../../src/games/sword/render/faraway.ts';
import { createSwordScene } from '../../src/games/sword/render/scene.ts';
import { DECK, WATER } from '../../src/games/sword/rules.ts';

beforeAll(loadPhysics);
const placesOf = (o: InstancedMesh): Vector3[] => Array.from({ length: o.count }, (_, i) => {
  const m = new Matrix4();
  o.getMatrixAt(i, m);
  return new Vector3().setFromMatrixPosition(m);
});
const named = (o: Object3D, name: string): InstancedMesh => o.getObjectByName(name) as InstancedMesh;

describe('archery', () => {
  /** The furthest to the side any part of a target or balloon is, as a part of how far off, up to `far` m. */
  const edges: { far: number; edge: number }[] = [];
  for (let seed = 0; seed < 200; seed++) {
    for (const t of course(seed, 4)) for (let clock = 0; clock < 12; clock++) {
      const c = centreAt(t, clock);
      const wide = t.balloons ? Math.max(...t.balloons.map((b) => Math.abs(b.x) + b.r)) + 0.9 : RADIUS * 1.07;
      edges.push({ far: -c.z, edge: (Math.abs(c.x) + wide) / -c.z });
    }
  }
  const covers = (x: number, far: number, wide: number): boolean => far > 0 && edges.some((e) => far < e.far + 1 && (Math.abs(x) - wide) / far < e.edge);

  it('has nobody and no leaves between an archer and a target', () => {
    const range = new Range();
    for (const p of placesOf(range.crowd.mesh)) expect(covers(p.x, -p.z, 0.7), JSON.stringify(p)).toBe(false);
    const all = plants(createRng(8));
    for (const p of [...all.trees, ...all.bushes]) expect(covers(p.x, -p.z, 2.6 * p.size), JSON.stringify(p)).toBe(false);
  });

  it('has butterflies by day, over the grass and never before a target', () => {
    const b = new Butterflies(createRng(2));
    for (let t = 0; t < 120; t += 0.1) {
      b.update(3, 0.1);
      for (const p of placesOf(b.mesh)) {
        if (covers(p.x, -p.z, 0.15)) throw new Error(`${t} s: ${p.toArray()}`);
        expect(p.y).toBeGreaterThan(0.1);
        expect(p.y).toBeLessThan(1.3);
      }
    }
    const range = new Range();
    const seen = [15, 25, 30, 40].map((dist) => {
      range.update({ spec: { ...course(1, 4)[0]!, dist }, coming: 0 } as ArcheryView, 1 / 60);
      return named(range.group, 'butterflies').visible;
    });
    expect(seen).toEqual([true, true, true, false]);
  });

  /** What the people feel most in the second after an arrow with `points` was seen, `late` s after the hit. */
  function felt(points: number, late = 0): string {
    const scene = createArcheryScene() as OwnScene & { range: Range };
    const m = new ArcheryMatch({ mode: 'singles', length: 3, controllers: {}, difficulty: 'normal', seed: 3 });
    const v = m.view.scene as ArcheryView;
    scene.update(v, 1 / 60);
    const hit = { ...v, phase: 'show', result: { points, stuck: false, balloon: null, kite: false, hedge: false } } as unknown as ArcheryView;
    for (let t = late; t < late + 1; t += 1 / 60) scene.update({ ...hit, t }, 1 / 60);
    const { mood } = scene.range.crowd;
    return (Object.keys(mood) as (keyof typeof mood)[]).filter((k) => mood[k] > 0.5).join() || 'nothing';
  }
  it('is watched by people who cheer for a ten, clap for a good one and are sorry for a miss, unless it is long ago', () => {
    expect([10, 8, 5, 0].map((p) => felt(p))).toEqual(['joy', 'claps', 'nothing', 'oh']);
    expect([10, 0].map((p) => felt(p, 0.6))).toEqual(['nothing', 'nothing']);
  });

  it('begins the next match with quiet people', () => {
    const scene = createArcheryScene() as OwnScene & { range: Range };
    const { crowd } = scene.range;
    crowd.cheer();
    for (let i = 0; i < 40; i++) crowd.update(1 / 60);
    expect(crowd.mood.joy).toBe(1);
    scene.cut();
    expect(crowd.mood.joy).toBe(0);
  });
});

describe('bowling', () => {
  it('has guests at tables behind everyone who plays, each on a stool', () => {
    const g = new Guests();
    const at = placesOf(g.crowd.mesh);
    expect(at.length).toBeGreaterThan(8);
    for (const p of at) {
      expect(p.z).toBeGreaterThan(8.4); // behind the camera of a throw
      expect(p.z).toBeLessThan(12.6); // before the wall
      expect(Math.min(...TABLES.map(([x, z]) => Math.abs(Math.hypot(p.x - x, p.z - z) - 0.82)))).toBeLessThan(1e-6);
    }
    for (const [i, a] of at.entries()) for (const b of at.slice(i + 1)) expect(a.distanceTo(b)).toBeGreaterThan(0.6);
  });

  it('lets them be glad once for a strike or a spare, and sorry for a poor ball', () => {
    const scene = createBowlingScene() as OwnScene & { guests: Guests };
    const m = new BowlingMatch({ mode: 'doubles', length: 5, controllers: {}, difficulty: 'easy', seed: 4 });
    const cheers = vi.spyOn(scene.guests.crowd, 'cheer');
    const sighs = vi.spyOn(scene.guests.crowd, 'sigh');
    const [clears, poor] = [new Set<string>(), new Set<string>()];
    for (let i = 0; i < 20 * 900 && (m.view.scene as BowlingView).phase !== 'over'; i++) {
      m.step(1 / 20);
      const v = m.view.scene as BowlingView;
      if (v.phase === 'show' && v.result) {
        if (v.result.clear) clears.add(`${v.slot} ${v.frame} ${v.ball}`);
        else if (v.result.felled < 3) poor.add(`${v.slot} ${v.frame} ${v.ball}`);
      }
      scene.update(v, 1 / 20);
    }
    expect(clears.size).toBeGreaterThan(2);
    expect(poor.size).toBeGreaterThan(0);
    expect(cheers).toHaveBeenCalledTimes(clears.size + 1); // and for the winner
    expect(sighs).toHaveBeenCalledTimes(poor.size);
    m.dispose();
  }, 30_000);
});

describe('the sword duel', () => {
  it('is cheered once a round', () => {
    const deck = new Deck();
    const cheers = vi.spyOn(deck.crowd, 'cheer');
    const m = new SwordMatch({ mode: 'singles', length: 2, controllers: {}, difficulty: 'normal', seed: 2 });
    let [rounds, was] = [0, ''];
    for (let i = 0; i < 30 * 400 && m.view.winner === null; i++) {
      m.step(1 / 30);
      const v = m.view.scene as SwordView;
      if (v.phase === 'fall' && was !== 'fall') rounds++;
      was = v.phase;
      deck.update(v, 1 / 30);
    }
    expect(rounds).toBeGreaterThan(1);
    expect(cheers).toHaveBeenCalledTimes(rounds);
  });

  it('has people behind the boards, dry, and far from the swords', () => {
    for (const p of placesOf(new Deck().crowd.mesh)) {
      expect(p.y).toBeGreaterThan(WATER + 1);
      expect(Math.max(Math.abs(p.x), Math.abs(p.z))).toBeGreaterThan(19);
    }
  });

  it('has boats that stay on the open side and gulls that stay high up, for an hour', () => {
    const [boats, gulls] = [new Boats(createRng(1)), new Gulls(createRng(1))];
    for (let t = 0; t < 3600; t += 0.5) {
      boats.update(0.5);
      gulls.update(0.5);
      for (const p of placesOf(boats.group.children[0] as InstancedMesh)) if (p.z < OPEN.near - 0.01 || Math.abs(p.x) > OPEN.side + 0.01) throw new Error(`a boat at ${p.toArray()}`);
      for (const p of placesOf(gulls.mesh)) if (p.y < 6 || Math.hypot(p.x, p.z) < DECK.reach[0] + 8) throw new Error(`a gull at ${p.toArray()}`);
    }
  });
});

describe('with less motion', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('butterflies, boats and gulls keep still', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    for (const o of [new Butterflies(createRng(1)), new Gulls(createRng(1)), new Boats(createRng(1))]) {
      const mesh = o instanceof Boats ? (o.group.children[0] as InstancedMesh) : o.mesh;
      const before = placesOf(mesh);
      for (let i = 0; i < 60; i++) o.update(...([0.1, 0.1] as unknown as [number, number]));
      placesOf(mesh).forEach((p, i) => expect(p.distanceTo(before[i]!)).toBeLessThan(1e-3));
    }
  });
});

describe('someone who comes when the match is already over', () => {
  /** How glad the people are 1 s later, and when the end was seen. */
  function glad(scene: OwnScene & { crowd: Crowd }, before: unknown, over: unknown): [late: number, seen: number, again: number] {
    const second = (v: unknown): number => { for (let i = 0; i < 60; i++) scene.update(v, 1 / 60); return scene.crowd.mood.joy; };
    const late = second(over);
    scene.cut();
    scene.update(before, 1 / 60);
    const seen = second(over);
    scene.cut();
    return [late, seen, second(over)];
  }
  it('does not hear the cheer, and whoever saw the end does once', () => {
    const setup = { mode: 'singles', length: 2, controllers: {}, difficulty: 'normal', seed: 2 } as const;
    const archery = createArcheryScene() as OwnScene & { range: Range };
    const arrows = new ArcheryMatch({ ...setup, length: 3 }).view.scene as ArcheryView;
    expect(glad(Object.assign(archery, { crowd: archery.range.crowd }), arrows, { ...arrows, phase: 'over', winners: [0] })).toEqual([0, 1, 0]);

    const bowling = createBowlingScene() as OwnScene & { guests: Guests };
    const m = new BowlingMatch({ ...setup, length: 5 });
    const pins = m.view.scene as BowlingView;
    expect(glad(Object.assign(bowling, { crowd: bowling.guests.crowd }), pins, { ...pins, phase: 'over', winners: [0] })).toEqual([0, 1, 0]);
    m.dispose();

    const sword = createSwordScene() as OwnScene & { deck: Deck };
    const swords = new SwordMatch(setup).view.scene as SwordView;
    const [a, b] = swords.fighters;
    expect(glad(Object.assign(sword, { crowd: sword.deck.crowd }), swords, { ...swords, phase: 'over', fighters: [a, { ...b, fallen: true }] })).toEqual([0, 1, 0]);
  });
});

it('the face of a target keeps its own colours in every light', () => {
  const faces: unknown[] = [];
  new TargetMesh().group.traverse((o: Object3D) => { if (o instanceof Mesh && o.geometry instanceof CircleGeometry && o.geometry.parameters.radius === RADIUS) faces.push(o.material); });
  expect(faces).toHaveLength(1);
  expect(faces[0]).toBeInstanceOf(MeshBasicMaterial);
  expect((faces[0] as MeshBasicMaterial).toneMapped).toBe(false);
});
