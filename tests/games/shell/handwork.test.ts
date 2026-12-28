import { Mesh, Quaternion, Vector3, type BufferAttribute, type Object3D } from 'three';
import { beforeAll, describe, expect, it, vi, afterEach } from 'vitest';
import type { GameEvent } from '../../../src/core/game.ts';
import { GUN } from '../../../src/games/shell/render/gun.ts';
import { waits } from '../../../src/games/shell/render/lying.ts';
import { world } from '../../../src/games/shell/render/seats.ts';
import { ShellScene } from '../../../src/games/shell/render/scene.ts';
import { TOP } from '../../../src/games/shell/render/sitter.ts';
import { MOUTH } from '../../../src/games/shell/render/uses/opening.ts';
import type { ItemKind, Seat, ShellKind } from '../../../src/games/shell/rules.ts';
import { frame, place, v3 } from './film.ts';
import { choose, night, see, turnOf } from './play.ts';
import { begin, box, cylinder, depth, figures, NAMES, SEATS, through, use, type Film } from './using.ts';

beforeAll(figures, 60_000);
afterEach(() => vi.unstubAllGlobals());

const KINDS = ['mirror', 'cracker', 'dice', 'bag', 'carbon', 'chili', 'doll'] as const satisfies readonly ItemKind[];
const SOLID: Partial<Record<ItemKind, (p: Vector3) => number>> = {
  mirror: (p) => Math.min(cylinder(v3(p.x, p.y, p.z + 0.0345), 0.036, 0.001, 0.014), box(p, v3(0, 0.0075, 0.045), v3(0.009, 0.009, 0.06))),
  cracker: (p) => box(p, v3(0, 0.008, 0.0165), v3(0.074, 0.0145, 0.054)),
  chili: (p) => cylinder(p, 0.019, 0, 0.062),
};
const all = (o: Object3D, test: RegExp): Object3D[] => { const l: Object3D[] = []; o.traverseVisible((x) => { if (test.test(x.name)) l.push(x); }); return l; };
const extra = { extra: ['coin'] as ItemKind[] };
/** Before the paper can copy anything, something must have been used. */
function ready(kind: ItemKind, w: 0 | 1): Film {
  const f = begin(kind, w, extra);
  if (kind !== 'carbon') return f;
  choose(f.m, `item:${see(f.m).seats[0]!.items[1]!.id}`);
  choose(f.m, 'use');
  through(f);
  return f;
}

describe.each(SEATS.map((w) => [NAMES[w], w] as const))('%s', (_, w) => {
  const hidden = (kind: ItemKind): boolean => w === 1 && (kind === 'mirror' || kind === 'cracker');

  it.each(KINDS)('%s: nothing jumps, and it is used up', (kind) => {
    const f = ready(kind, w);
    use(f);
    const me = f.scene.sitters[w];
    const at = (): Record<string, Vector3 | null> => ({ thing: f.thing()?.visible ? place(f.thing()!) : null, right: me.palm('R').at, left: me.palm('L').at, cloth: all(f.scene.root, new RegExp(`^cloth ${w}`)).map((o) => place(o))[0] ?? null });
    let before = at();
    const far: Record<string, number> = {};
    through(f, () => {
      const { move } = see(f.m);
      const now = at();
      if (move && move.age > 0.3) for (const [k, p] of Object.entries(now)) if (p && before[k]) far[k] = Math.max(far[k] ?? 0, p.distanceTo(before[k]!));
      before = now;
    }, 8);
    for (const [k, d] of Object.entries(far)) expect(d, k).toBeLessThan(0.12);
    expect(f.thing()).toBeUndefined();
    expect(see(f.m).seats[0]!.items.some((x) => x.id === f.id)).toBe(false);
  });

  it.each(KINDS.filter((k) => SOLID[k] && !hidden(k)))('%s: no finger is deep inside it', (kind) => {
    const f = begin(kind, w);
    use(f);
    f.go(0.6);
    let [n, worst, at] = [0, 0, ''];
    through(f, () => {
      const { move } = see(f.m);
      if (!move || move.job !== kind || !f.thing()?.visible || move.k >= 0.04 || n++ % 3) return;
      const d = depth(f.scene, w, f.thing()!, SOLID[kind]!);
      if (d > worst) [worst, at] = [d, `along ${move.along.toFixed(2)}, k ${move.k.toFixed(2)}`];
    });
    expect(n).toBeGreaterThan(8);
    expect(worst, at).toBeLessThan(0.006);
  });

  it.each(KINDS)('%s: put back halfway, all is where it was', (kind) => {
    const f = ready(kind, w);
    const [home, turn, size] = [place(f.thing()!), f.thing()!.quaternion.clone(), f.thing()!.scale.x];
    const first = f.thing()!.children.map((c) => (c as Mesh).material);
    use(f);
    f.go(1.3, (t) => (kind === 'dice' || kind === 'chili' ? -0.2 : kind === 'mirror' || kind === 'cracker' ? -0.8 * Math.min(1, t * 2) : 0.3 * Math.sin(t * 9)));
    expect(see(f.m).move).toMatchObject({ job: kind });
    choose(f.m, 'back');
    f.go(2);
    const o = f.thing()!;
    expect(place(o).distanceTo(home)).toBeLessThan(0.003);
    expect(o.quaternion.angleTo(turn)).toBeLessThan(0.02);
    expect(o.scale.x).toBeCloseTo(size, 2);
    expect(o.scale.y).toBeCloseTo(size, 2);
    expect(o.visible).toBe(true);
    o.children.forEach((c, i) => {
      expect((c as Mesh).material).toBe(first[i]);
      if (kind === 'dice') expect(c.quaternion.angleTo(new Quaternion())).toBeLessThan(1e-6);
    });
    expect(all(f.scene.root, /cloth|ghost|copy/)).toEqual([]);
  });

  it.each(['mirror', 'cracker'] as const)('%s: the cloth is over it before the hand lets go, then it goes to its place', (kind) => {
    const f = begin(kind, w);
    use(f);
    const pulled = (): Object3D | undefined => all(f.scene.root, /pulled cloth/)[0];
    let [seen, covered] = [0, false];
    const shown = new Set<string>();
    through(f, () => {
      const { move } = see(f.m);
      for (const o of all(f.scene.root, /^item/)) if (o.userData.kind === kind && move && place(o).distanceTo(place(o.parent!, waits(w, 'cloth'))) > 0) shown.add(move.age > 0.5 ? 'in the hand' : 'on the table');
      if (!move || !pulled()) return;
      seen++;
      if (move.k < 0.97 || covered) return;
      covered = true;
      // Each corner of the thing is under it.
      const at = (pulled() as Mesh).geometry.getAttribute('position') as BufferAttribute;
      const [lo, hi] = [v3(9, 9, 9), v3(-9, -9, -9)];
      const p = new Vector3();
      for (let i = 0; i < at.count; i++) { p.fromBufferAttribute(at, i); lo.min(p); hi.max(p); }
      const near = world(w, v3(0, 0, -0.45));
      for (const [x, z] of [[-0.06, -0.04], [0.06, 0.04]] as const) expect(near.x + x > lo.x && near.x + x < hi.x && near.z + z > lo.z && near.z + z < hi.z, `${x} ${lo.toArray()} ${hi.toArray()}`).toBe(true);
      expect(lo.y).toBeGreaterThan(TOP - 0.001);
    });
    expect(seen).toBeGreaterThan(30);
    expect(covered).toBe(true);
    const [cloth] = all(f.scene.root, new RegExp(`^cloth ${w}`));
    expect(place(cloth!).distanceTo(waits(w, 'cloth'))).toBeLessThan(0.002);
    expect(pulled()).toBeUndefined();
    if (w === 0) expect(shown.has('in the hand')).toBe(true);
  });

  it.each([1, 2, 3, 4, 5, 6])('the die shows what the match said, whatever that is (seed %i)', (seed) => {
    const f = begin('dice', w, { seed });
    use(f);
    let n = 0;
    let top = 0;
    let still = 0;
    through(f, () => {
      const { move, used } = see(f.m);
      if (used?.kind !== 'dice' || !move || move.over < 1.5) return;
      n = used.n!;
      const face = f.thing()!.children[0]!;
      const ups = [v3(1, 0, 0), v3(-1, 0, 0), v3(0, 1, 0), v3(0, -1, 0), v3(0, 0, 1), v3(0, 0, -1)].map((v) => v.transformDirection(face.matrixWorld).y);
      top = [2, 5, 1, 6, 3, 4][ups.indexOf(Math.max(...ups))]!;
      expect(Math.max(...ups)).toBeGreaterThan(0.999);
      expect(place(f.thing()!).y).toBeCloseTo(TOP, 3);
      still++;
    });
    expect(still).toBeGreaterThan(20);
    expect(top).toBe(n);
  });

  it('the die lies still in a hand that is still, and flies on the way it was thrown: never back, never into the table', () => {
    const f = begin('dice', w);
    use(f);
    f.go(0.7);
    const hand = f.scene.sitters[w];
    const seen = (): Vector3 => hand.root.getObjectByName('handR')!.worldToLocal(place(f.thing()!, v3(0, 0.016, 0)));
    const first = seen();
    let trembles = 0;
    f.go(0.5, () => 0, () => { trembles = Math.max(trembles, seen().distanceTo(first)); });
    expect(trembles).toBeLessThan(0.002);
    const path: Vector3[] = [];
    let [low, n] = [9, 0];
    through(f, () => {
      const { move } = see(f.m);
      if (!move || move.over < 0.13) return;
      const o = f.thing()!.children[0] as Mesh;
      path.push(place(o));
      const at = o.geometry.getAttribute('position') as BufferAttribute;
      for (let i = 0; i < at.count; i++) low = Math.min(low, o.localToWorld(new Vector3().fromBufferAttribute(at, i)).y);
      n++;
    });
    expect(n).toBeGreaterThan(60);
    expect(low, 'on the table, not in it').toBeGreaterThan(TOP - 0.0005);
    const way = path.at(-1)!.clone().sub(path[0]!).setY(0);
    expect(way.length(), 'it goes somewhere').toBeGreaterThan(0.12);
    way.normalize();
    for (let i = 1; i < path.length; i++) expect(path[i]!.clone().sub(path[i - 1]!).dot(way), `${i}`).toBeGreaterThan(-1e-6);
    // The hand went that way too.
    const local = way.clone().multiplyScalar(w ? -1 : 1);
    expect(local.x).toBeLessThan(-0.5);
  });

  it('what is given goes into the bag, and what is new comes out of it', () => {
    const f = begin('bag', w, extra);
    const given = see(f.m).seats[0]!.items[1]!.id;
    use(f);
    const mouth = world(w, MOUTH);
    let [goes, near, comes] = [0, 9, 9];
    const born = new Set<string>();
    through(f, () => {
      const [o] = all(f.scene.root, new RegExp(`^goes in ${given}$`));
      if (o) { goes++; near = Math.min(near, place(o).distanceTo(mouth)); }
      for (const x of see(f.m).seats[0]!.items) {
        const name = `item ${x.id}`;
        const n = f.scene.root.getObjectByName(name);
        if (!n || x.id === given || x.id === f.id || born.has(name)) continue;
        born.add(name);
        comes = Math.min(comes, place(n).distanceTo(mouth));
      }
    });
    expect(goes).toBeGreaterThan(10);
    expect(near).toBeLessThan(0.05);
    expect(born.size).toBe(2);
    expect(comes).toBeLessThan(0.1);
    expect(all(f.scene.root, /goes in/)).toEqual([]);
  });

  it('the doll is squeezed between both hands, and then waits beside the gun', () => {
    const f = begin('doll', w);
    use(f);
    const wide: number[] = [];
    let off = 0;
    through(f, () => {
      const { move } = see(f.m);
      if (!move || move.k <= 0 || move.k >= 1) return;
      wide.push(f.thing()!.scale.x);
      const [r, l] = [f.scene.sitters[w].palm('R').at, f.scene.sitters[w].palm('L').at];
      off = Math.max(off, r.lerp(l, 0.5).distanceTo(place(f.thing()!, v3(0, 0.036, 0))));
    });
    expect(Math.min(...wide)).toBeLessThan(Math.max(...wide) * 0.75);
    expect(off).toBeLessThan(0.07);
    const [doll] = all(f.scene.root, new RegExp(`^waiting doll ${w}`));
    expect(place(doll!).distanceTo(waits(w, 'doll'))).toBeLessThan(0.002);
  });

  it('chili is a red cloud', () => {
    const f = begin('chili', w);
    use(f);
    let most = 0;
    through(f, () => { most = Math.max(most, f.scene.air.count); });
    expect(most).toBeGreaterThan(30);
  });

  it('the paper brings a copy of what was used last, and it is gone at the end', () => {
    const f = ready('carbon', w);
    use(f);
    const seen = new Set<string>();
    through(f, () => { for (const o of all(f.scene.root, /ghost|copy/)) seen.add(o.name); }, 7);
    expect([...seen]).toEqual(['ghost coin', 'copy coin']);
    expect(all(f.scene.root, /ghost|copy/)).toEqual([]);
  });
});

describe('what waits does its work', () => {
  const B: ShellKind = 'blank';
  const L: ShellKind = 'live';
  /** The player at the table with things of their own, and what waits before each. */
  function table(things: ItemKind[], seats: Partial<Seat>[], load: ShellKind[] = [L, B, L, B], his: ItemKind[] = []): { scene: ShellScene; go(sec: number, each?: () => void): GameEvent[]; m: ReturnType<typeof night>; until(of: () => boolean): void } {
    const [scene, m] = [new ShellScene(), night({ lamps: 4, load: [load], things: [[things, his]], seats })];
    const go = (sec: number, each: () => void = () => {}): GameEvent[] => {
      const heard: GameEvent[] = [];
      for (let i = 0; i < sec * 60; i++) { frame(scene, m, 60, heard); each(); }
      return heard;
    };
    const until = (of: () => boolean): void => { for (let i = 0; i < 60 * 40 && !of(); i++) frame(scene, m); expect(of()).toBe(true); };
    until(() => turnOf(0)(see(m)));
    go(1);
    return { scene, m, go, until };
  }
  const flash = (scene: ShellScene): number => { let most = 0; scene.root.traverse((o) => { if ('isPointLight' in o) most = Math.max(most, (o as unknown as { intensity: number }).intensity); }); return most; };

  it.each([false, true])('a mirror rises, one flash comes back out of it, and it breaks (calm: %s)', (calm) => {
    if (calm) vi.stubGlobal('matchMedia', () => ({ matches: true }));
    const { scene, m, go, until } = table([], [{}, { trap: 'mirror' }]);
    choose(m, 'at:2');
    until(() => see(m).phase.name === 'mirror');
    const mirror = (): Object3D | undefined => all(scene.root, /^sprung mirror/)[0];
    let [flashes, lit, high, first] = [0, false, 0, 0];
    go(1.6, () => {
      const v = see(m);
      if (mirror()) high = Math.max(high, place(mirror()!).y);
      const now = flash(scene) > 15;
      if (now && !lit) { flashes++; first = v.phase.t; }
      lit = now;
    });
    expect(high).toBeGreaterThan(1.15);
    expect(mirror(), 'broken').toBeUndefined();
    expect(all(scene.root, /^cloth/)).toEqual([]);
    expect(flashes).toBe(calm ? 0 : 1);
    if (!calm) expect(Math.abs(first - 0.63)).toBeLessThan(0.05);
  });

  it.each(['saw', 'dice', 'oil', 'doll', 'spare', 'driver', 'glove', 'mirror'] as const)('a firecracker flies at what was picked up, and both are gone: %s', (kind) => {
    const { scene, m, go, until } = table([kind, 'coin'], [{}, { trap: 'cracker' }], undefined, ['tea']);
    const { id } = see(m).seats[0]!.items[0]!;
    choose(m, `item:${id}`);
    choose(m, 'use');
    if (see(m).asking) choose(m, 'live');
    if (see(m).taking) choose(m, `take:${see(m).seats[1]!.items[0]!.id}`);
    until(() => see(m).seats[0]!.items.length === 1);
    const saw = (): Object3D | undefined => scene.root.getObjectByName(`item ${id}`);
    const cracker = (): Object3D | undefined => all(scene.root, /^sprung cracker/)[0];
    let [near, hand] = [9, 0];
    let [there, sparks] = [0, 0];
    go(0.55, () => {
      if (!saw()?.visible || !cracker()) return;
      there++;
      near = Math.min(near, place(saw()!).distanceTo(place(cracker()!)));
      hand = Math.max(hand, Math.min(...(['R', 'L'] as const).map((S) => scene.sitters[0].palm(S).at.distanceTo(place(saw()!)))));
    });
    expect(hand, 'it is still in the hand').toBeLessThan(0.2);
    expect(there).toBeGreaterThan(20);
    expect(near).toBeLessThan(0.06);
    go(0.2, () => { sparks = Math.max(sparks, scene.air.count); });
    expect([saw(), cracker()]).toEqual([undefined, undefined]);
    expect(sparks).toBeGreaterThan(30);
  });

  it('a doll hops when it does the same, and is gone', () => {
    const { scene, m, go, until } = table(['matches'], [{ lamps: 2 }, { doll: true, lamps: 2 }]);
    choose(m, `item:${see(m).seats[0]!.items[0]!.id}`);
    choose(m, 'use');
    choose(m, 'touch');
    m.input(0, { kind: 'key', key: 'act', down: true });
    until(() => !see(m).seats[1]!.doll);
    let high = 0;
    go(1, () => { for (const o of all(scene.root, /^sprung doll/)) high = Math.max(high, place(o).y - TOP); });
    expect(high).toBeGreaterThan(0.07);
    go(0.5);
    expect(all(scene.root, /doll/)).toEqual([]);
  });

  it('Dalang rubs his eyes at once and now and then until the next load, but never with a gun in his hands', () => {
    const { scene, m, go, until } = table(['chili'], [{}, {}], [B, B, L, B, L, B]);
    choose(m, `item:${see(m).seats[0]!.items[0]!.id}`);
    choose(m, 'use');
    m.input(0, { kind: 'key', key: 'act', down: true });
    until(() => see(m).seats[1]!.blind);
    m.input(0, { kind: 'key', key: 'act', down: false });
    let [rubs, was] = [0, false];
    go(9, () => {
      const now = scene.sitters[1].rub > 0;
      if (now && !was) rubs++;
      was = now;
    });
    expect(rubs).toBeGreaterThanOrEqual(2);
    choose(m, 'at:2');
    let bad = 0;
    go(12, () => { if (scene.sitters[1].rub > 0 && scene.hold.by === 1) bad++; });
    expect(bad).toBe(0);
  });

  it('what he laid a trap with burns in his hand, and only then one sees what it was', () => {
    const f = begin('mirror', 1, { extra: ['coin'], seats: [{}, { trap: 'cracker' }] });
    use(f);
    let [near, seen] = [9, 0];
    f.go(2, undefined, () => {
      const [cracker] = all(f.scene.root, /^sprung cracker/);
      const mine = f.thing();
      if (!cracker || !mine) return;
      seen++;
      near = Math.min(near, place(mine).distanceTo(place(cracker)));
    });
    expect(seen).toBeGreaterThan(20);
    expect(near).toBeLessThan(0.06);
    expect(f.thing()).toBeUndefined();
  });

  it.each(SEATS)('seat %i, whose hands were tied by a doll in their own turn, still holds the gun and shoots', (w) => {
    const f = begin('cuffs', w, { load: ['blank', 'live', 'blank', 'live', 'live'], seats: [{}, { doll: true }] });
    use(f);
    through(f, () => {}, 8);
    expect(see(f.m).seats[0]!.tied, 'the doll did the same').toBe('tied');
    choose(f.m, 'at:2');
    const { scene } = f;
    let [worst, n] = [0, 0];
    f.go(2.2, undefined, () => {
      if (see(f.m).phase.name !== 'aim' || scene.hold.k < 1) return;
      n++;
      const at = (S: 'R' | 'L', p: Vector3): number => scene.sitters[w].palm(S).at.distanceTo(place(scene.gun.root, p));
      worst = Math.max(worst, at('R', GUN.grip), at('L', v3(0, -0.014, GUN.slide(0))));
    });
    expect(n).toBeGreaterThan(30);
    expect(worst).toBeLessThan(0.08);
  });

  it('what Dalang lays down is never drawn, and nothing tells which it was', () => {
    const f: Film[] = (['mirror', 'cracker'] as const).map((kind) => begin(kind, 1));
    const told = f.map((x) => {
      let s = '';
      use(x);
      through(x, () => {
        const { move } = see(x.m);
        if (!move || move.k >= 1) return;
        x.scene.root.traverseVisible((o) => { if (o instanceof Mesh && !/^item/.test(o.parent?.name ?? '')) s += o.matrixWorld.elements.map((n) => n.toFixed(3)).join(); });
      });
      expect(all(x.scene.root, /^item/)).toEqual([]);
      return s;
    });
    expect(told[0] === told[1]).toBe(true);
  });
});
