import { Mesh, Quaternion, type Object3D, type Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import type { View } from '../../../src/core/follow.ts';
import { ShellScene } from '../../../src/games/shell/render/scene.ts';
import { EDGE } from '../../../src/games/shell/render/loose.ts';
import { DOLL, LAMP, lampPlace, lie, waits } from '../../../src/games/shell/render/lying.ts';
import { local, seatsOf, towards, world } from '../../../src/games/shell/render/seats.ts';
import { SEAT, TOP } from '../../../src/games/shell/render/sitter.ts';
import { film, frame, right, sees, v3 } from './film.ts';
import { all, does, table } from './pair.ts';
import { choose, see, turnOf, whole } from './play.ts';
import { TV, at, begins, eyesOf, flat, free, from, headOf, many, named, order, people, slots } from './round.ts';

beforeAll(people, 60_000);

describe('seats at the larger table', () => {
  it.each([3, 4] as const)('%i: from the left end round the back to the right end, Dalang in the middle of the back', (n) => {
    const { players, dalang, table: size } = seatsOf(n, null);
    expect(size).toBe(1.3);
    const place = (w: number): Vector3 => world(w, v3(0, 0, 0));
    // From the side, where the camera is far out on x: what is left in the picture is large in z, the back is small in x.
    const z = players.map((w) => place(w).z);
    expect([...z].sort((a, b) => b - a)).toEqual(z);
    expect(place(dalang).x).toBeCloseTo(-(SEAT + 0.3 * EDGE), 9);
    expect(Math.abs(place(dalang).z)).toBeLessThan(1e-9);
    for (const w of players) expect(Math.hypot(place(w).x, place(w).z) - EDGE * 1.3, 'as close to its edge as at the small one').toBeCloseTo(SEAT - EDGE, 9);
    for (const w of [...players, dalang]) for (const u of [...players, dalang]) if (w !== u) expect(place(w).distanceTo(place(u))).toBeGreaterThan(0.95);
    for (const w of players) expect(place(w).x, 'nobody has their back to the picture').toBeLessThan(0.3);
  });
  it('whoever looks is at the front, and the others are round the table as before', () => {
    for (const n of [3, 4] as const) {
      const side = seatsOf(n, null);
      for (const eyes of slots(n)) {
        const own = seatsOf(n, eyes);
        expect(world(own.players[0]!, v3(0, 0, 0)).distanceTo(v3(0, 0, SEAT + 0.3 * EDGE))).toBeLessThan(1e-9);
        const far = (s: typeof own, i: number, j: number): number => world(s.players[i]!, v3(0, 0, 0)).distanceTo(world(s.players[j]!, v3(0, 0, 0)));
        for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) expect(far(own, i, j)).toBeCloseTo(far(side, (i + eyes) % n, (j + eyes) % n), 9);
      }
    }
  });
  it('are turned there and back', () => {
    for (const n of [3, 4] as const) for (const eyes of [null, ...slots(n)]) for (const w of [...seatsOf(n, eyes).players, seatsOf(n, eyes).dalang]) {
      expect(local(w, world(w, v3(0.3, 0.8, -0.2))).distanceTo(v3(0.3, 0.8, -0.2))).toBeLessThan(1e-9);
      for (const u of seatsOf(n, eyes).players) if (u !== w) {
        const { turn, back } = towards(w, u);
        const p = local(w, world(u, v3(0, 0, 0)));
        expect(Math.sin(turn) * p.z - Math.cos(turn) * p.x, 'straight at them').toBeCloseTo(0, 9);
        expect(Math.hypot(p.x, p.z) + back).toBeGreaterThan(1.35);
      }
    }
  });
  it('12 things and 4 lamps each lie apart from each other, from the gun and from the shells', () => {
    for (const of of [1, 6, 7, 12]) {
      const { players } = seatsOf(4, null);
      const spots = players.flatMap((w) => [
        ...Array.from({ length: of }, (_, i) => ({ ...lie(w, i, of), what: `thing ${i} of ${w}`, r: 0 })).map((x) => ({ ...x, r: 0.062 * x.size })),
        ...Array.from({ length: 4 }, (_, i) => ({ at: lampPlace(w, i), what: `lamp ${i} of ${w}`, r: LAMP })),
        // A cloth and a doll are as wide as long, or nearly: these are the corners of the first, and the doll's own.
        { at: waits(w, 'cloth'), what: `the cloth of ${w}`, r: 0.1 }, { at: waits(w, 'doll'), what: `the doll of ${w}`, r: 0.037 * DOLL },
        ...[-0.315, 0.315].map((x) => ({ at: world(w, v3(x, TOP, -0.36)), what: `a hand of ${w}`, r: 0.05 })),
      ]);
      const him = seatsOf(4, null).dalang;
      spots.push({ at: world(him, v3(-0.12, TOP, -0.41)), what: 'the cup', r: 0.06 }, ...[-0.19, 0.19].map((x) => ({ at: world(him, v3(x, TOP, -0.34)), what: 'a hand of Dalang', r: 0.05 })));
      spots.forEach((a, i) => {
        const r = Math.hypot(a.at.x, a.at.z);
        if (!a.what.includes('hand')) expect(r + a.r, `${a.what} is on the table`).toBeLessThan(EDGE * 1.3 - 0.1);
        expect(r - a.r, `${a.what} leaves room in the middle`).toBeGreaterThan(0.36);
        for (const b of spots.slice(i + 1)) expect(flat(a.at, b.at) - a.r - b.r, `${a.what} and ${b.what}`).toBeGreaterThan(0);
      });
    }
  });
});

describe.each([3, 4] as const)('%i at one screen', (n) => {
  it('sit there whole, each in their own colour, with Dalang and his hat in the middle', () => {
    const [scene, m] = [from(TV), table(n, { round: 2 })];
    const c = film(scene, m, free);
    const heads = [...scene.sitters, scene.sitter(scene.loader)].map(headOf);
    expect(heads).toHaveLength(n + 1);
    expect(heads.map((h) => sees(c, h) && sees(c, h.clone().add(v3(0, 0.2, 0))))).toEqual(heads.map(() => true));
    expect(new Set([...scene.sitters, scene.sitter(scene.loader)].map((s) => s.dye)).size).toBe(n + 1);
    expect(named(scene, /^hat$/)).toHaveLength(1);
    expect(named(scene, /^(stool|seat \d)$/)).toHaveLength(n + 1);
  });
  it('see all lamps and things, 12 before each, and no head is before any of them', () => {
    const [scene, m] = [from(TV), table(n, { seed: 3, round: 3, things: [slots(n).map(() => many(12))] })];
    const step = all(m, 3, 60);
    let looks = 0;
    for (let i = 0; i < 60 * 60; i++) {
      const c = frame(scene, m);
      step();
      const v = see(m);
      if (i % 15 || !['turn', 'aim', 'pump', 'shot', 'fill', 'drop'].includes(v.phase.name)) continue;
      looks++;
      const eye = v3(c.pos.x, c.pos.y, c.pos.z);
      // Whoever does something with a thing bows over their own.
      const heads = [...scene.sitters.filter((s, k) => !s.out && v.move?.by !== v.seats[k]!.slot), scene.sitter(scene.loader)].map(headOf);
      if (v.phase.name !== 'shot') for (const h of heads) expect(sees(c, h), `a head in ${v.phase.name}`).toBe(true);
      for (const o of [...named(scene, /^lamp \d \d$/), ...named(scene, /^item \d+$/).filter((x) => Math.abs(x.position.y - TOP) < 0.04)]) {
        expect(sees(c, at(o)), `${o.name} in ${v.phase.name}`).toBe(true);
        const way = at(o).sub(eye);
        for (const h of heads) {
          const k = h.clone().sub(eye).dot(way) / way.lengthSq();
          if (k < 1) expect(h.distanceTo(eye.clone().addScaledVector(way, k)), `a head before ${o.name} in ${v.phase.name}`).toBeGreaterThan(0.2);
        }
      }
    }
    expect(looks).toBeGreaterThan(60);
  }, 90_000);
});

describe('from a seat of one’s own', () => {
  it.each(([3, 4] as const).flatMap((n) => slots(n).map((s) => [n, s] as const)))('at a table of %i, slot %i sees everyone else', (n, slot) => {
    const [scene, m] = [from(eyesOf(slot)), table(n, { round: 2 })];
    const c = film(scene, m, free);
    for (const s of [...scene.sitters.slice(1), scene.sitter(scene.loader)]) expect(sees(c, headOf(s))).toBe(true);
    for (const o of named(scene, /^(lamp|item) /)) expect(sees(c, at(o)), o.name).toBe(true);
  });
  it('whoever is out sits up in their own eyes, and lies over the table in those of the others', () => {
    const m = begins(4, 1, { lamps: 1, load: [['live', 'blank', 'blank']] });
    const scenes = [eyesOf(0), eyesOf(2), TV].map(from);
    const step = (): void => { m.step(1 / 60); for (const s of scenes) s.update(see(m), 1 / 60); };
    while (!free(see(m))) step();
    does(m, 1, 'at:0');
    step();
    while (!free(see(m))) step();
    for (let i = 0; i < 90; i++) step();
    expect(see(m).friends!.out).toEqual([0]);
    expect([scenes[0]!.sitters[0]!, scenes[1]!.sitters[2]!, scenes[2]!.sitters[0]!].map((s) => s.out)).toEqual([false, true, true]);
  }, 60_000);
  it('everyone wears the same on every screen', () => {
    const dye = (view: View): string[] => { const [scene, m] = [from(view), table(4)]; frame(scene, m); const o = order(view, 4); return slots(4).map((s) => scene.sitters[o.indexOf(s)]!.dye); };
    for (const s of slots(4)) expect(dye(eyesOf(s))).toEqual(dye(TV));
  });
  it('somebody who moves to another screen in the middle finds everything in its place', () => {
    const [scene, m] = [from(TV), table(4, { round: 3, things: [slots(4).map(() => many(12))] })];
    film(scene, m, free);
    scene.from(eyesOf(2));
    frame(scene, m);
    const fresh = from(eyesOf(2));
    frame(fresh, m);
    const spots = (s: ShellScene): string[] => named(s, /^(lamp \d \d|item \d+)$/).map((o) => `${o.name} ${at(o).toArray().map((x) => (x + 0).toFixed(3)).join()}`).sort();
    expect(spots(scene)).toHaveLength(64);
    expect(spots(scene)).toEqual(spots(fresh));
  });
});

it('whoever is out lies on nobody\u2019s things but their own', () => {
  const m = begins(4, 1, { round: 1, lamps: 1, load: [['live', 'blank', 'blank']], things: [slots(4).map(() => many(12))] });
  const scene = from(TV);
  film(scene, m, free);
  does(m, 1, 'at:2');
  film(scene, m, (v) => v.phase.name === 'pump');
  film(scene, m, (v) => free(v) && v.phase.t > 1.5);
  const own = new Set(see(m).seats[2]!.items.map((x) => `item ${x.id}`));
  const others = named(scene, /^item \d+$/).filter((o) => !own.has(o.name)).map(at);
  for (const S of ['L', 'R'] as const) {
    const hand = scene.sitters[2]!.palm(S).at;
    expect(Math.min(...others.map((o) => flat(o, hand))), S).toBeGreaterThan(0.1);
    for (const n of [1, 3]) for (const T of ['L', 'R'] as const) expect(flat(scene.sitters[n]!.palm(T).at, hand)).toBeGreaterThan(0.2);
  }
});

describe('against Dalang afterwards', () => {
  const at3 = (o: Object3D): string => { const p = at(o); return [p.x, p.y, p.z, o.getWorldQuaternion(new Quaternion()).y].map((x) => (x + 0).toFixed(3)).join(); };
  const seated = (s: ShellScene): string[] => [...s.sitters.map((x) => at3(x.root)), at3(s.loading.cup.o), ...named(s, /^(stool|seat \d)$/).map(at3)];
  it('there is a stool for each from the first picture on', () => {
    const scene = new ShellScene();
    frame(scene, whole({ seed: 4 }));
    expect(named(scene, /^seat \d$/).map((o) => at(o).toArray().map((x) => +x.toFixed(2) + 0))).toEqual([[0, 0, 0.98], [0, 0, -0.98]]);
  });
  it.each([['from the side', TV], ['from a seat', eyesOf(2)]] as const)('everything is where it always was, once four have played %s', (_, view) => {
    const scene = from(view);
    film(scene, table(4, { round: 2 }), free);
    scene.cut();
    scene.from(TV);
    const fresh = new ShellScene();
    for (const s of [scene, fresh]) {
      const m = whole({ seed: 4 });
      film(s, m, turnOf(0));
      choose(m, 'at:2');
      let i = 0;
      film(s, m, (v) => v.phase.name === 'pump', (_v, c) => right(s, see(m), c, i++, {}));
    }
    expect(seated(scene)).toEqual(seated(fresh));
  });
});

it('no more than 450 calls for a picture, shadows and all, with 12 before each of four', () => {
  const [scene, m] = [from(TV), table(4, { round: 3, things: [slots(4).map(() => many(12))] })];
  film(scene, m, free);
  let [seen, shadows] = [0, 0];
  scene.root.traverseVisible((o) => {
    if (!(o instanceof Mesh) && !('isSprite' in o)) return;
    const parts = o instanceof Mesh && Array.isArray(o.material) ? o.material.length : 1;
    seen += parts;
    if (o.castShadow) shadows += parts;
  });
  console.log('for four', seen, shadows);
  expect(seen + shadows).toBeLessThanOrEqual(430); // and some for smoke, sparks and what a hand brings along
  // What stands inside the clay throws no shadow of its own.
  const inside: boolean[] = [];
  scene.root.getObjectByName('lamp 0 0')!.children.slice(1).forEach((o) => o.traverse((x) => { if (x instanceof Mesh) inside.push(x.castShadow); }));
  expect(inside.some((x) => x)).toBe(false);
});
