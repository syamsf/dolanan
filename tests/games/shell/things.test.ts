import { PointLight, SpotLight } from 'three';
import { Box3, InstancedMesh, Mesh, Vector3, type BufferGeometry, type Material, type Object3D } from 'three';
import { describe, expect, it } from 'vitest';
import { disposeTree } from '../../../src/core/render/dispose.ts';
import { Air } from '../../../src/games/shell/render/air.ts';
import { GUN, Gun } from '../../../src/games/shell/render/gun.ts';
import { Room } from '../../../src/games/shell/render/room.ts';
import { LYING } from '../../../src/games/shell/render/items.ts';
import { drape, lid } from '../../../src/games/shell/render/items12.ts';
import { MAKE } from '../../../src/games/shell/render/made.ts';
import { DOLL, LAMP, lampPlace, lie, waits } from '../../../src/games/shell/render/lying.ts';
import { local, type Player } from '../../../src/games/shell/render/seats.ts';
import { SEAT, TOP } from '../../../src/games/shell/render/sitter.ts';
import { barrelEnd, blangkon, cup, grasp, lampBowl, shell } from '../../../src/games/shell/render/things.ts';
import { charmTag } from '../../../src/games/shell/render/charms.ts';
import { Traps } from '../../../src/games/shell/render/traps.ts';
import { ITEMS } from '../../../src/games/shell/rules.ts';
import { WORDS } from '../../../src/games/shell/words.ts';
import { CHARMS } from '../../../src/games/shell/charms.ts';

const meshes = (o: Object3D): Mesh[] => {
  const all: Mesh[] = [];
  o.traverse((x) => { if (x instanceof Mesh) all.push(x); });
  return all;
};
const gun = (): Object3D => {
  const g = new Gun();
  g.update(1);
  return g.root;
};
/** Without its flame. */
const bowl = (): Object3D => {
  const { o } = lampBowl();
  o.children.slice(2).forEach((c) => c.removeFromParent());
  return o;
};

describe('the things on the table', () => {
  // Width, height and depth, then the middle, in m, measured on the approved mockup (docs/mockups/last-shell).
  it.each<[string, () => Object3D, number[]]>([
    ['a live shell', () => shell('live'), [0.0423, 0.094, 0.043, 0, 0, 0]],
    ['a blank', () => shell('blank'), [0.0423, 0.094, 0.043, 0, 0, 0]],
    ['the saw', MAKE.saw, [0.1389, 0.0148, 0.0599, -0.0018, 0.008, -0.0043]],
    ['a lamp', bowl, [0.0675, 0.057, 0.068, 0, 0.0285, 0]],
    ['the cup', cup, [0.125, 0.13, 0.125, 0, 0.065, 0]],
    ['the hat', blangkon, [0.508, 0.2876, 0.5522, 0, 0.1472, 0.0339]],
    ['a charm', () => charmTag('kendang'), [0.062, 0.1125, 0.004, 0, -0.0562, 0]],
    ['the mirror', MAKE.mirror, [0.0786, 0.0173, 0.1471, 0, 0.0087, 0]], ['the firecracker', MAKE.cracker, [0.077, 0.0243, 0.0891, 0, 0.0119, 0]], ['the screwdriver', MAKE.driver, [0.1335, 0.0244, 0.0215, 0.0018, 0.0115, 0]],
    ['the shaker', MAKE.shaker, [0.0868, 0.1092, 0.0868, 0, 0.0546, 0]], ['the spare shell', MAKE.spare, [0.0423, 0.094, 0.043, 0, 0.047, 0]], ['the oil', MAKE.oil, [0.0538, 0.152, 0.0538, 0, 0.076, 0]],
    ['the die', MAKE.dice, [0.032, 0.032, 0.032, 0, 0.016, 0]], ['the bag', MAKE.bag, [0.0781, 0.0767, 0.0572, 0.002, 0.0383, 0.0001]], ['the carbon', MAKE.carbon, [0.0951, 0.0031, 0.0681, 0.0035, 0.0019, -0.004]],
    ['the chili', MAKE.chili, [0.0406, 0.0646, 0.041, 0, 0.0323, 0]], ['the doll', MAKE.doll, [0.0714, 0.0872, 0.068, 0, 0.0436, 0]], ['the chalk', MAKE.chalk, [0.056, 0.0133, 0.0136, 0, 0.0068, 0]],
    ['the cloth', drape, [0.165, 0.0245, 0.135, 0, 0.0152, 0]], ['the lid', lid, [0.094, 0.019, 0.094, 0, -0.0065, 0]],
    ['the screw', () => { const g = new Gun().screw; g.position.set(0, 0, 0); return g; }, [0.0189, 0.017, 0.017, -0.0071, 0, 0]],
    ['the end of the barrel', barrelEnd, [0.0414, 0.205, 0.042, 0, 0.0025, 0]],
    ['the gun', gun, [0.063, 0.1922, 0.938, 0, -0.0451, -0.167]],
  ])('%s is as large as in the mockup', (_, make, want) => {
    const o = make();
    o.updateMatrixWorld(true);
    const box = new Box3().setFromObject(o, true);
    const got = [...box.getSize(new Vector3()).toArray(), ...box.getCenter(new Vector3()).toArray()];
    got.forEach((v, i) => expect(Math.abs(v - want[i]!), `${i}: ${v}`).toBeLessThan(0.02 * Math.max(want[i % 3]!, 0.02)));
  });

  it('tell a live shell from a blank by its shape too, but not in the dark', () => {
    expect(meshes(shell('live')).length).toBeGreaterThan(meshes(shell('blank')).length);
    expect(meshes(shell('dark')).length).toBe(meshes(shell('blank')).length);
  });

  it('are copies that share what they are made of, but each lamp has its own light', () => {
    const [a, b] = [shell('live'), shell('live')];
    expect(a).not.toBe(b);
    expect(meshes(a)[0]!.geometry).toBe(meshes(b)[0]!.geometry);
    const [p, q] = [lampBowl(), lampBowl()];
    p.set(true, 1);
    q.set(false, 1);
    const color = (o: Object3D): string => ((meshes(o)[0]!.material as unknown as { color: { getHexString(): string } }).color.getHexString());
    expect(color(p.o)).not.toBe(color(q.o));
    expect(q.o.children.slice(2).every((c) => !c.visible)).toBe(true);
    expect(p.o.children.every((c) => c.visible)).toBe(true);
  });

  it('are let go of on the graphics card with the scene', () => {
    const [room, air, theGun] = [new Room(), new Air(), new Gun()];
    room.root.add(air.root, theGun.root, shell('live'), ...ITEMS.map((k) => MAKE[k]()), lampBowl().o, cup(), blangkon(), barrelEnd(), ...CHARMS.map(charmTag));
    const waiting = new Set<object>();
    const watch = (x: { addEventListener(t: 'dispose', f: () => void): void }): void => { waiting.add(x); x.addEventListener('dispose', () => waiting.delete(x)); };
    for (const m of meshes(room.root)) {
      watch(m.geometry as BufferGeometry);
      for (const mat of [m.material].flat()) watch(mat as Material);
      if (m instanceof InstancedMesh) watch(m);
    }
    expect(waiting.size).toBeGreaterThan(40);
    disposeTree(room.root);
    expect(waiting.size).toBe(0);
  });

  it('are held deeper in the hand the thicker they are', () => {
    const [thin, thick] = [grasp(0.012), grasp(0.031)];
    expect(thick.out).toBeGreaterThan(thin.out);
    expect(thick.grip).toBeLessThan(thin.grip);
    expect(grasp(0.0185)).toEqual({ grip: 0.12, out: 0.009, on: 0.025 });
    expect(grasp(1)).toEqual(grasp(0.055));
    expect(grasp(0)).toEqual(grasp(0.004));
  });
});

const boxOf = (o: Object3D): Box3 => {
  o.updateMatrixWorld(true);
  return new Box3().setFromObject(o, true);
};

describe('all things', () => {
  it.each(ITEMS)('%s stands on the table, is made of few parts, and all copies share them', (kind) => {
    const [a, b] = [MAKE[kind](), MAKE[kind]()];
    expect(Math.abs(boxOf(a).min.y)).toBeLessThan(0.001);
    expect(meshes(a).length).toBeLessThanOrEqual(3);
    expect(a).not.toBe(b);
    meshes(a).forEach((m, i) => expect(m.geometry).toBe(meshes(b)[i]!.geometry));
    const size = boxOf(a).getSize(new Vector3());
    expect(Math.max(...size.toArray()), 'to be seen').toBeGreaterThan(kind === 'dice' ? 0.03 : 0.05);
  });

  /** How much of the table a thing of any kind takes at most in that place, x and z, with the way it may be turned. */
  function taken(by: Player, n: number, of: number): Box3 {
    const { at, size } = lie(by, n, of);
    const all = new Box3();
    for (const kind of ITEMS) for (const yaw of [-0.1, 0, 0.1]) {
      const o = MAKE[kind]();
      o.position.copy(at);
      o.rotation.y = (by ? Math.PI : 0) + (LYING[kind] ?? 0) + yaw;
      o.scale.setScalar(1.15 * size);
      all.union(boxOf(o));
    }
    return all;
  }
  const flat = (b: Box3): Box3 => new Box3(b.min.clone().setY(0), b.max.clone().setY(1));
  /** What else is there: lamps, the stand of the gun, the row of shells before they are gathered, and the cup. */
  const others: [string, Box3][] = [
    ...([0, 1] as const).flatMap((w) => Array.from({ length: w ? 4 : 5 }, (_, n): [string, Box3] => [`lamp ${w} ${n}`, new Box3().setFromCenterAndSize(lampPlace(w, n), new Vector3(LAMP * 2, 1, LAMP * 2))])),
    ...([0, 1] as const).flatMap((w): [string, Box3][] => [
      [`cloth ${w}`, new Box3().setFromCenterAndSize(waits(w, 'cloth'), new Vector3(0.18, 1, 0.155))], [`doll ${w}`, new Box3().setFromCenterAndSize(waits(w, 'doll'), new Vector3(0.0714 * DOLL, 1, 0.068 * DOLL))],
    ]),
    ['the stand', new Box3(new Vector3(-0.09, 0, -0.09), new Vector3(0.09, 1, 0.09))],
    ['the shells', new Box3(new Vector3(-0.33, 0, 0.145), new Vector3(0.33, 1, 0.255))],
    ['the cup', new Box3().setFromCenterAndSize(new Vector3(0.37, 0.5, -0.49), new Vector3(0.12, 1, 0.12))],
  ];
  it.each([[0, 8], [0, 20], [1, 8], [1, 20]] as const)('lie before seat %i without touching each other or anything else, up to %i', (by, of) => {
    const all = Array.from({ length: of }, (_, n) => flat(taken(by, n, of)));
    all.forEach((a, i) => {
      all.slice(i + 1).forEach((b, k) => expect(a.intersectsBox(b), `${i} and ${i + 1 + k}`).toBe(false));
      for (const [name, b] of others) expect(a.intersectsBox(flat(b)), `${i} and ${name}`).toBe(false);
      for (const x of [a.min.x, a.max.x]) for (const z of [a.min.z, a.max.z]) expect(Math.hypot(x, z), `${i} on the table`).toBeLessThan(0.76);
    });
  });
  it('so do a cloth and a doll of each', () => {
    const waiting = others.filter(([name]) => /cloth|doll/.test(name));
    expect(waiting).toHaveLength(4);
    for (const [name, b] of waiting) {
      for (const [other, o] of others) if (other !== name) expect(b.intersectsBox(o), `${name} and ${other}`).toBe(false);
      for (const x of [b.min.x, b.max.x]) for (const z of [b.min.z, b.max.z]) expect(Math.hypot(x, z), `${name} on the table`).toBeLessThan(0.75);
    }
  });
  it('so do the lamps, also the fifth that was bought', () => {
    const lamps = others.filter(([name]) => name.startsWith('lamp'));
    expect(lamps).toHaveLength(9);
    for (const [name] of lamps) {
      const [, w, n] = name.split(' ').map(Number) as [number, Player, number];
      const at = lampPlace(w, n);
      expect(Math.hypot(at.x, at.z) + LAMP, name).toBeLessThan(0.745);
      for (let k = 0; k < n; k++) expect(at.distanceTo(lampPlace(w, k)), `${name} and ${k}`).toBeGreaterThan(2 * LAMP);
      for (const [other, b] of others) if (!other.startsWith('lamp')) expect(b.distanceToPoint(at), `${name} and ${other}`).toBeGreaterThan(LAMP * 0.9);
    }
  });
  it('lie where they lay when one more comes, until there are nine', () => {
    for (const by of [0, 1] as const) {
      for (let of = 1; of <= 8; of++) for (let n = 0; n < of; n++) {
        expect(lie(by, n, of)).toEqual(lie(by, n, 8));
        expect(lie(by, n, of).size).toBe(1);
      }
      for (let of = 9; of <= 20; of++) for (let n = 0; n < of; n++) {
        expect(lie(by, n, of)).toEqual(lie(by, n, 20));
        expect(lie(by, n, of).size).toBe(0.72);
      }
      expect(lie(by, 0, 8).at.y).toBe(TOP);
      expect(local(by, lie(by, 0, 8).at).z).toBeLessThan(-0.4);
      expect(Math.abs(lie(by, 0, 8).at.z)).toBeLessThan(SEAT);
    }
  });
});

describe('the gun', () => {
  const end = (g: Gun): number => {
    g.root.updateMatrixWorld(true);
    return new Box3().setFromObject(g.root, true).min.z;
  };
  it('has a short barrel as soon as it is sawn, and its muzzle is where the barrel ends', () => {
    const g = new Gun();
    g.update(1 / 60);
    expect(end(g)).toBeCloseTo(GUN.muzzle, 1);
    expect(Math.abs(end(g) - g.muzzle.z)).toBeLessThan(0.02);
    g.sawn = true;
    g.update(1 / 60);
    expect(Math.abs(end(g) - GUN.cut)).toBeLessThan(0.02);
    expect(Math.abs(end(g) - g.muzzle.z)).toBeLessThan(0.02);
    g.sawn = false;
    for (let i = 0; i < 90; i++) g.update(1 / 60);
    expect(Math.abs(end(g) - g.muzzle.z)).toBeLessThan(0.02);
  });
  it('shows the cut only while it is being sawn', () => {
    const g = new Gun();
    const kerf = g.root.children[0]!;
    for (const [cut, sawn, seen] of [[0, false, false], [0.5, false, true], [1, true, false]] as const) {
      Object.assign(g, { cut, sawn });
      g.update(1 / 60);
      expect(kerf.visible).toBe(seen);
    }
  });
});

describe('chalk on the gun', () => {
  const words = [WORDS.c_live, WORDS.c_blank].flat();
  it.each(words)('writes %s on its side, from left to right, without leaving the metal', (word) => {
    const { chalk } = new Gun();
    chalk.word = word;
    expect(chalk.root.visible).toBe(true);
    expect([chalk.tip(0).down, chalk.tip(1).down]).toEqual([true, true]);
    expect(chalk.tip(0).at.z, 'the shooter reads it from the right').toBeGreaterThan(chalk.tip(1).at.z + 0.05);
    let [was, lifted] = [chalk.tip(0).at, 0];
    for (let k = 0; k <= 1; k += 0.005) {
      const { at, down } = chalk.tip(k);
      expect(at.distanceTo(was)).toBeLessThan(0.006);
      expect(Math.abs(at.y - 0.003)).toBeLessThan(0.02);
      expect(Math.abs(at.z - 0.02)).toBeLessThan(0.064);
      if (!down) lifted++;
      was = at;
    }
    expect(lifted).toBeGreaterThan(5);
  });
  it('is wiped off, and another word begins anew', () => {
    const { chalk } = new Gun();
    expect(chalk.root.visible).toBe(false);
    chalk.word = 'LIVE';
    chalk.done = 1;
    chalk.word = 'LIVE';
    expect(chalk.done).toBe(1);
    chalk.word = 'BLANK';
    expect(chalk.done).toBe(0);
    chalk.word = null;
    expect(chalk.root.visible).toBe(false);
  });
});

describe('what waits beside the gun', () => {
  const air = new Air();
  const side = (cloth: boolean, doll: boolean) => ({ cloth, doll });
  const seen = (t: Traps): string[] => t.root.children.filter((o) => o.visible).map((o) => o.name);
  it('comes from above, stays, and is gone when it is over', () => {
    const t = new Traps();
    t.update([side(true, false), side(false, true)], null, air, 1 / 60);
    expect(seen(t)).toEqual(['cloth 0', 'waiting doll 1']);
    const cloth = t.root.getObjectByName('cloth 0')!;
    expect(cloth.position.y).toBeGreaterThan(TOP + 0.1);
    for (let i = 0; i < 60; i++) t.update([side(true, false), side(false, true)], null, air, 1 / 60);
    expect(cloth.position.toArray()).toEqual(waits(0, 'cloth').toArray());
    expect(boxOf(t.root.getObjectByName('waiting doll 1')!).min.y).toBeCloseTo(TOP, 2);
    t.update([side(false, false), side(false, false)], null, air, 1 / 60);
    expect(seen(t)).toEqual([]);
  });
});

describe('the room', () => {
  const light = (r: Room): number[] => {
    const all: number[] = [];
    r.root.traverse((o) => { if ('isLight' in o) all.push((o as unknown as { intensity: number }).intensity); });
    return all;
  };
  it.each([false, true])('is lit again some time after a bang, and as it was after a reset (calm: %s)', (calm) => {
    const r = new Room();
    const run = (sec: number): void => { for (let i = 0; i < sec * 60; i++) r.update(1 / 60, calm); };
    run(1);
    const before = light(r);
    r.bang(1, true, new Vector3(0, 1, 0), calm);
    if (calm) expect(Math.max(...light(r).map((v, i) => v - before[i]!)), 'no flash').toBeLessThanOrEqual(0);
    else expect(Math.max(...light(r))).toBeGreaterThan(30);
    run(0.3);
    expect(light(r)[0]! + light(r)[1]!).toBeLessThan((before[0]! + before[1]!) * 0.6);
    run(3);
    light(r).forEach((v, i) => expect(Math.abs(v - before[i]!)).toBeLessThan(2));
    r.root.traverse((o) => expect([...o.position.toArray(), o.rotation.x, o.rotation.z].every(Number.isFinite)).toBe(true));
  });

  /** The lights that stand on the table, before the one who looks and before the other one, and how far the hanging lamp shines to that side. */
  const sides = (r: Room): [number, number] => {
    const at: [number, number] = [0, 0];
    r.root.traverse((o) => { if (o instanceof PointLight && Math.abs(o.position.z) > 0.2 && Math.abs(o.position.z) < 0.5) at[o.position.z > 0 ? 0 : 1] = o.intensity; });
    return at;
  };
  it('with both in the dark hardly anything is left of the lamp above', () => {
    const r = new Room();
    const run = (): number => { for (let i = 0; i < 180; i++) r.update(1 / 60, false); let at = 0; r.root.traverse((o) => { if (o instanceof SpotLight) at = o.intensity; }); return at; };
    const before = run();
    r.dark = [true, true];
    expect(run()).toBeLessThan(before * 0.45);
    r.dark = [false, false];
    expect(run()).toBeGreaterThan(before * 0.9);
  });
  it.each([0, 1] as const)('in the dark side %i has no light any more, and the other one keeps its own', (w) => {
    const r = new Room();
    const run = (sec: number): void => { for (let i = 0; i < sec * 60; i++) r.update(1 / 60, false); };
    const other = w ? 0 : 1;
    r.lit = [2, 2];
    run(2);
    const before = sides(r);
    r.lit = w ? [2, 0] : [0, 2];
    r.dark = w ? [false, true] : [true, false];
    run(3);
    const [now, target] = [sides(r), (r.root.children.find((o) => o.name === 'target'))!];
    expect(now[w]).toBeLessThan(0.01);
    expect(now[other]).toBeCloseTo(before[other], 2);
    expect(target.position.z * (w ? 1 : -1), 'the lamp above leans away from it').toBeGreaterThan(0.2);
    r.dark = [false, false];
    r.lit = [3, 3];
    run(3);
    expect(Math.min(...sides(r))).toBeGreaterThan(0.2);
    expect(Math.abs(target.position.z + 0.1)).toBeLessThan(0.05);
  });
});

describe('the air', () => {
  it('holds 110 bits at most, and none after 3 s', () => {
    const a = new Air();
    a.puff(new Vector3(), 60, 0.1, 0.5);
    a.sparks(new Vector3(), 60, 1);
    a.embers(20);
    expect(a.count).toBe(110);
    a.update(1 / 60);
    const drawn = a.root.children.reduce((n, o) => n + (o as InstancedMesh).count, 0);
    expect(drawn).toBe(110);
    for (let i = 0; i < 180; i++) a.update(1 / 60);
    expect(a.count).toBe(0);
    expect(a.root.children.every((o) => (o as InstancedMesh).count === 0)).toBe(true);
    a.puff(new Vector3(), 5, 0.1, 0.5);
    a.clear();
    expect(a.count).toBe(0);
  });
});
