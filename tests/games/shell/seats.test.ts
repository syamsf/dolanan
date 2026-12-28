import { DoubleSide, FrontSide, type Material, Mesh, type Object3D, SkinnedMesh, Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { loadPeople } from '../../../src/core/render/person/people.ts';
import { FULL_VIEW, type View } from '../../../src/core/follow.ts';
import type { CameraPose } from '../../../src/core/game.ts';
import type { ShellMatch, ShellView } from '../../../src/games/shell/match.ts';
import { byItself } from '../../../src/games/shell/moves.ts';
import { ShellScene } from '../../../src/games/shell/render/scene.ts';
import { local, turned, world, type Who } from '../../../src/games/shell/render/seats.ts';
import { SEAT, TOP } from '../../../src/games/shell/render/sitter.ts';
import { NINE, type ItemKind, type Look } from '../../../src/games/shell/rules.ts';
import { film, frame, right, sees, v3 } from './film.ts';
import { both, does, two, type Setup } from './pair.ts';
import { phase, see, whole } from './play.ts';

beforeAll(async () => {
  await loadPeople('bowler', async (at) => new Response(readFileSync([at.replace(/^\/@fs/, ''), `${process.cwd()}${at}`].map((p) => p.split('?')[0]!).find((p) => existsSync(p))!)));
}, 60_000);

const TV = FULL_VIEW[0]!;
const EYES = [{ side: 0, camera: 'solo' }, { side: 1, camera: 'solo', slot: 2 }] as const satisfies readonly View[];
const from = (view: View): ShellScene => { const s = new ShellScene(); s.from(view); return s; };
const free = (v: ShellView): boolean => v.phase.name === 'turn' && !v.move && !v.taking;
const headOf = (s: { root: Object3D }): Vector3 => s.root.getObjectByName('head')!.getWorldPosition(v3(0, 0, 0)).add(v3(0, 0.2, 0));
const named = (scene: ShellScene, of: RegExp): Object3D[] => { const l: Object3D[] = []; scene.root.traverseVisible((o) => { if (of.test(o.name)) l.push(o); }); return l; };
const many = (n: number): ItemKind[] => Array.from({ length: n }, (_, i) => NINE[i % NINE.length]!);
/** A match in which `slot` begins. */
function begins(slot: 0 | 2, o: Setup): ShellMatch {
  for (let seed = 1; ; seed++) { const m = two({ ...o, seed }); if (see(m).up === slot) return m; }
}

describe('a seat', () => {
  it('is turned there and back', () => {
    for (const w of [0, 1, 2, 3] as const) {
      const v = v3(0.3, 0.8, -0.2);
      expect(local(w, world(w, v)).distanceTo(v)).toBeLessThan(1e-9);
      expect(world(w, v3(0, 0, -SEAT)).length(), 'everybody looks at the middle').toBeLessThan(1e-9);
      expect(turned(w, v).length()).toBeCloseTo(v.length(), 9);
    }
    expect(([0, 1, 2, 3] as const).map((w) => world(w, v3(0, 0, 0)).toArray().map((x) => Math.round(x / SEAT) + 0))).toEqual([[0, 0, 1], [0, 0, -1], [-1, 0, 0], [1, 0, 0]]);
  });
});

describe('two at one screen', () => {
  it('sit at the ends of the table, whole, with Dalang and his hat between them before the cloth', () => {
    const [scene, m] = [from(TV), begins(0, { round: 2 })];
    const c = film(scene, m, free);
    expect([scene.eyes, scene.loader]).toEqual([false, 2]);
    const [a, b, d] = [headOf(scene.sitters[0]), headOf(scene.sitters[1]), headOf(scene.sitter(2))];
    expect([a.z > 0.6, b.z < -0.6, d.x < -0.6]).toEqual([true, true, true]);
    expect([a, b, d].map((h) => sees(c, h)), 'all three are in the picture').toEqual([true, true, true]);
    expect(named(scene, /^hat$/)).toHaveLength(1);
    expect(named(scene, /^hat$/)[0]!.getWorldPosition(v3(0, 0, 0)).distanceTo(d)).toBeLessThan(0.3);
    expect(c.pos.x, 'the camera is across from him').toBeGreaterThan(1.5);
    expect(new Set([scene.sitters[0].dye, scene.sitters[1].dye, scene.sitter(2).dye]).size).toBe(3);
    const faces = (s: { root: Object3D }): number => { let n = 0; s.root.traverse((o) => { if (o instanceof Mesh && o.geometry.getAttribute('skinIndex') && o.name !== 'glove') n += o.geometry.index!.count; }); return n; };
    expect(faces(scene.sitters[0]), 'nobody is without a head').toBe(faces(scene.sitters[1]));
  });
  it('everything that is told by the table can be seen, with 20 things before each, and no head is before any of it', () => {
    const [scene, m] = [from(TV), begins(2, { round: 3, things: [[many(20), many(20)]] })];
    let looks = 0;
    const step = both(m, 3);
    for (let i = 0; i < 60 * 45; i++) {
      const c = frame(scene, m);
      step();
      if (i % 15) continue;
      const v = see(m);
      if (!['turn', 'aim', 'pump', 'shot', 'fill', 'drop'].includes(v.phase.name)) continue;
      looks++;
      const eye = v3(c.pos.x, c.pos.y, c.pos.z);
      const heads = [...scene.sitters, scene.sitter(2)].filter((s) => !s.out).map(headOf);
      for (const o of [...named(scene, /^lamp \d \d$/), ...named(scene, /^item \d+$/).filter((x) => x.position.y < TOP + 0.04)]) {
        const at = o.getWorldPosition(v3(0, 0, 0));
        expect(sees(c, at), `${o.name} in ${v.phase.name}`).toBe(true);
        const way = at.clone().sub(eye);
        for (const h of heads) {
          const k = h.clone().sub(eye).dot(way) / way.lengthSq();
          if (k < 1) expect(h.distanceTo(eye.clone().addScaledVector(way, k)), `a head before ${o.name} in ${v.phase.name}`).toBeGreaterThan(0.2);
        }
      }
    }
    expect(looks).toBeGreaterThan(60);
  }, 60_000);
});

describe('Dalang at the side', () => {
  it.each([['from the side', TV], ['from slot 0', EYES[0]], ['from slot 2', EYES[1]]] as const)('loads the gun and touches nothing of theirs, with 20 things before each: %s', (_, view) => {
    const [scene, m] = [from(view), begins(0, { round: 3, things: [[many(20), many(20)]] })];
    let [cup, hand] = [9, 9];
    film(scene, m, phase('drop'));
    film(scene, m, free, (v, c) => {
      const him = scene.sitter(scene.loader);
      const flat = (a: Vector3, b: Vector3): number => Math.hypot(a.x - b.x, a.z - b.z);
      const things = named(scene, /^(item \d+|lamp \d \d)$/).map((o) => o.getWorldPosition(v3(0, 0, 0)));
      const at = scene.loading.cup.o.position;
      if (at.y < TOP + 0.06) cup = Math.min(cup, ...things.map((t) => flat(t, at)));
      for (const S of ['L', 'R'] as const) { const p = him.palm(S).at; if (p.y < TOP + 0.1) hand = Math.min(hand, ...things.map((t) => flat(t, p))); }
      right(scene, v, c, 1, {});
    });
    expect(cup, 'the cup').toBeGreaterThan(0.095);
    expect(hand, 'his hands').toBeGreaterThan(0.08);
  }, 30_000);
  it('is at the left of slot 0 and at the right of slot 2, and the cloth is behind him', () => {
    for (const [view, x] of [[EYES[0], -1], [EYES[1], 1]] as const) {
      const [scene, m] = [from(view), begins(0, {})];
      film(scene, m, free);
      expect(Math.sign(headOf(scene.sitter(scene.loader)).x)).toBe(x);
      const cloth = named(scene, /^shadow$/).map((o) => o.getWorldPosition(v3(0, 0, 0)).x);
      expect(cloth.every((at) => Math.sign(at) === x && Math.abs(at) > 2)).toBe(true);
    }
  });
});

describe('from a seat of one\u2019s own', () => {
  it.each([[0, 0], [1, 2]] as const)('side %i: the own arms at the front, the other one across, and the gun in the hand of whoever has it', (side, slot) => {
    const [scene, m] = [from(EYES[side]), begins(slot, { round: 2 })];
    const c = film(scene, m, free);
    expect(scene.eyes).toBe(true);
    expect([c.pos.z > 0.8, Math.abs(c.pos.x) < 0.2]).toEqual([true, true]);
    expect(sees(c, headOf(scene.sitters[1]))).toBe(true);
    does(m, slot, `at:${2 - slot}`);
    film(scene, m, (v) => v.phase.name === 'aim' && v.phase.t > 2);
    expect(scene.hold.by, 'in the own hands').toBe(0);
    film(scene, m, (v) => free(v) && v.up !== slot);
    does(m, 2 - slot, `at:${slot}`);
    film(scene, m, (v) => v.phase.name === 'aim' && v.phase.t > 2);
    expect(scene.hold.by, 'in theirs').toBe(1);
  });
  it('each wears the same colour on every screen', () => {
    const dyes = [TV, ...EYES].map((view) => { const [scene, m] = [from(view), two()]; frame(scene, m); return scene.sitters.map((s) => s.dye); });
    expect(dyes[1]).toEqual(dyes[0]);
    expect(dyes[2]).toEqual([...dyes[0]!].reverse());
  });
});

describe('all that hands do', () => {
  const load: Look[] = ['live', 'blank', 'blank', 'live', 'blank', 'live'];
  it.each(NINE.flatMap((k) => ([0, 2] as const).map((s) => [k, s] as const)))('%s, by slot %i: right in every picture, from all three places', (kind, slot) => {
    for (const view of [TV, ...EYES]) {
      const [scene, m] = [from(view), begins(slot, { lamps: 4, load: [load], seats: [{ lamps: 2 }, { lamps: 2 }], things: [[[kind, 'tea'], [kind, 'tea']]] })];
      const c = film(scene, m, free);
      const mine = see(m).seats.find((s) => s.slot === slot)!.items;
      if (kind === 'card') expect(c).toBeDefined();
      does(m, slot, `item:${mine[0]!.id}`);
      does(m, slot, 'use');
      let n = 0;
      let used = false;
      for (let i = 0; i < 60 * 25 && !used; i++) {
        const v = see(m);
        if (v.taking) does(m, slot, `take:${v.seats.find((s) => s.slot !== slot)!.items[1]!.id}`);
        if (v.move) m.input(slot, { kind: 'reach', along: byItself(v.move.part, v.move.age) });
        const pose = frame(scene, m);
        right(scene, see(m), pose, n++, {});
        used = v.used !== null && free(see(m));
      }
      expect(used, 'it was used').toBe(true);
    }
  }, 60_000);
  it('a whole match by chance, from the side', () => {
    const [scene, m] = [from(TV), two({ seed: 11 })];
    const step = both(m, 11, 60);
    let n = 0;
    for (let i = 0; i < 60 * 240 && m.view.winner === null; i++) { step(); const c = frame(scene, m); right(scene, see(m), c, n++, {}); }
    expect(see(m).load).toBeGreaterThan(2);
  }, 60_000);
});

it('the next match against Dalang is as it always was', () => {
  const scene = from(TV);
  film(scene, two(), free);
  scene.cut();
  scene.from(FULL_VIEW[0]!);
  const old = new ShellScene();
  const pair = [scene, old].map((s): [CameraPose, unknown[]] => {
    const m = whole({ seed: 4 });
    const c = film(s, m, free);
    const at = (o: Object3D): number[] => o.getWorldPosition(v3(0, 0, 0)).toArray().map((x) => +x.toFixed(3) + 0);
    return [c, [s.eyes, s.loader, s.sitters.map((x) => [at(x.root), x.dye]), named(s, /^hat$/).map((o) => at(o).map((n) => +n.toFixed(1) + 0)), named(s, /^behind$/)[0]!.rotation.y, at(s.loading.cup.o), named(s, /^stool/).length]];
  });
  expect(pair[0]![1]).toEqual(pair[1]![1]);
  expect(pair[0]![0].fov).toBeCloseTo(pair[1]![0].fov, 3);
});
it('only arms that are looked into from inside are drawn from both sides: a whole figure costs twice as much so', () => {
  const skin = (s: { root: Object3D }): Material[] => { const all: Material[] = []; s.root.traverse((o) => { if (o instanceof SkinnedMesh) all.push(o.material as Material); }); return all; };
  const scene = from(EYES[0]);
  const m = two();
  frame(scene, m);
  const inside = skin(scene.sitters[0]);
  expect(inside.map((x) => x.side)).toEqual([DoubleSide]);
  scene.from(TV);
  frame(scene, m);
  const outside = skin(scene.sitters[0]);
  expect([...outside, ...skin(scene.sitters[1])].map((x) => x.side)).toEqual([FrontSide, FrontSide]);
  expect(String(outside[0]!.onBeforeCompile), 'the same paint').toBe(String(inside[0]!.onBeforeCompile));
  scene.from(EYES[0]);
  frame(scene, m);
  expect(skin(scene.sitters[0]), 'and nothing is made anew').toEqual(inside);
});
it('no more than 450 things are drawn', () => {
  const [scene, m] = [from(TV), two({ round: 3, things: [[many(20), many(20)]] })];
  film(scene, m, free);
  let n = 0;
  scene.root.traverseVisible((o) => { if (o instanceof Mesh || 'isSprite' in o) n += o instanceof Mesh && Array.isArray(o.material) ? o.material.length : 1; });
  console.log('drawn for two', n);
  expect(n).toBeLessThan(450);
});
