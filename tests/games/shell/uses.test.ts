import { existsSync, readFileSync } from 'node:fs';
import { BufferAttribute, Mesh, SkinnedMesh, Vector3, type Object3D } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { BONES, SIDES } from '../../../src/core/render/person/bones.ts';
import { loadPeople } from '../../../src/core/render/person/people.ts';
import type { ShellMatch, ShellView } from '../../../src/games/shell/match.ts';
import { byItself } from '../../../src/games/shell/moves.ts';
import type { Who } from '../../../src/games/shell/render/seats.ts';
import { ShellScene } from '../../../src/games/shell/render/scene.ts';
import { TOP } from '../../../src/games/shell/render/sitter.ts';
import type { ItemKind, ShellKind } from '../../../src/games/shell/rules.ts';
import { place, v3 } from './film.ts';
import { choose, see, turnOf, whole } from './play.ts';

// The surface of the figures, as the build has it: how a hand holds something is measured on what is drawn.
beforeAll(async () => {
  await loadPeople('bowler', async (at) => new Response(readFileSync([at.replace(/^\/@fs/, ''), `${process.cwd()}${at}`].map((p) => p.split('?')[0]!).find((p) => existsSync(p))!)));
}, 60_000);

const KINDS = ['magnifier', 'tea', 'matches', 'cuffs', 'coin', 'card', 'remedy'] as const satisfies readonly ItemKind[];
const SEATS = [0, 1] as const satisfies readonly Who[];
const NAMES = ['the player', 'Dalang'] as const;
const LOAD: ShellKind[] = ['live', 'blank', 'live', 'blank'];

/** Dalang uses what he has when the test wants it: the scene is told the match with the seats changed over. */
const swapped = (v: ShellView, w: Who): ShellView => {
  if (w === 0) return v;
  const other = (slot: number): number => (slot === 0 ? 2 : 0);
  const [a, b] = v.seats as [ShellView['seats'][0], ShellView['seats'][0]];
  return {
    ...v, up: other(v.up), seats: [{ ...b, slot: 0 }, { ...a, slot: 2 }], dealt: v.dealt.map((d) => ({ ...d, slot: other(d.slot) })),
    aim: v.aim && { by: other(v.aim.by), at: other(v.aim.at) }, move: v.move && { ...v.move, by: other(v.move.by) }, used: v.used && { ...v.used, by: other(v.used.by) },
  };
};
interface Film { scene: ShellScene; m: ShellMatch; id: number; w: Who; thing(): Object3D | undefined; go(sec: number, along?: (t: number) => number, each?: () => void): void }
function begin(kind: ItemKind, w: Who, o: { load?: ShellKind[]; lamps?: number; extra?: ItemKind[]; theirs?: ItemKind[]; a?: 'human' | 'ai' } = {}): Film {
  const scene = new ShellScene();
  const m = whole({ round: 2, load: [o.load ?? LOAD], things: [[[kind, ...(o.extra ?? [])], o.theirs ?? []]] });
  const go: Film['go'] = (sec, along, each) => {
    for (let i = 0; i < Math.round(sec * 60); i++) {
      if (along) m.input(0, { kind: 'reach', along: along((i + 1) / 60) });
      for (const e of m.step(1 / 60)) {
        const d = e.type === 'fx' ? e.data as { by?: number; at?: number; slot?: number } : null;
        const to = (n: number): number => (w ? (n === 0 ? 2 : 0) : n);
        scene.onEvent(d && e.type === 'fx' ? { ...e, data: { ...d, ...(d.by === undefined ? {} : { by: to(d.by) }), ...(d.at === undefined ? {} : { at: to(d.at) }), ...(d.slot === undefined ? {} : { slot: to(d.slot) }) } } : e);
      }
      const v = swapped(see(m), w);
      scene.update(v, 1 / 60);
      scene.root.updateMatrixWorld(true);
      scene.camera(v);
      each?.();
    }
  };
  while (!turnOf(0)(see(m))) go(1 / 60);
  go(1.5);
  const { id } = see(m).seats[0]!.items[0]!;
  return { scene, m, id, w, go, thing: () => scene.root.getObjectByName(`item ${id}`) };
}
const use = (f: Film): void => {
  choose(f.m, `item:${f.id}`);
  choose(f.m, 'use');
};
/** The whole movement by itself, until the hand is free. */
function through(f: Film, each: () => void = () => {}): void {
  let [t, part] = [0, ''];
  f.go(5, undefined, () => {
    const { move } = see(f.m);
    if (move && move.job !== 'pump') {
      if (move.part !== part) [part, t] = [move.part, -0.5];
      f.m.input(0, { kind: 'reach', along: byItself(move.part, Math.max(0, (t += 1 / 60))) });
    }
    each();
  });
}

/** How deep points of the hands are in something solid, m: `solid` says how far a point of the thing's own space is outside. */
function depth(scene: ShellScene, w: Who, o: Object3D, solid: (p: Vector3) => number): number {
  let worst = 0;
  const scale = o.getWorldScale(new Vector3()).x;
  scene.sitters[w].root.traverse((x) => {
    if (!(x instanceof SkinnedMesh) || !x.visible) return;
    const [bone, weight] = [x.geometry.getAttribute('skinIndex'), x.geometry.getAttribute('skinWeight')] as [BufferAttribute, BufferAttribute];
    for (let i = 0; i < bone.count; i++) {
      let best = 0;
      for (let k = 1; k < 4; k++) if (weight.getComponent(i, k) > weight.getComponent(i, best)) best = k;
      if (!/^(hand|f1|f2|thumb)/.test(BONES[bone.getComponent(i, best)]!)) continue;
      const p = x.localToWorld(x.getVertexPosition(i, new Vector3()));
      worst = Math.max(worst, -solid(o.worldToLocal(p)) * scale);
    }
  });
  return worst;
}
const cylinder = (p: Vector3, r: number, low: number, high: number): number => Math.max(Math.hypot(p.x, p.z) - r, low - p.y, p.y - high);
const box = (p: Vector3, at: Vector3, size: Vector3): number => Math.max(Math.abs(p.x - at.x) - size.x / 2, Math.abs(p.y - at.y) - size.y / 2, Math.abs(p.z - at.z) - size.z / 2);
const SOLID: Record<(typeof KINDS)[number], (p: Vector3) => number> = {
  magnifier: (p) => Math.min(cylinder(v3(p.x, p.z - 0.039, p.y - 0.0101), 0.009, -0.03, 0.03), cylinder(v3(p.x, p.y - 0.0101, p.z + 0.026), 0.043, -0.004, 0.004)),
  tea: (p) => cylinder(p, 0.0245 + (0.006 * p.y) / 0.095, 0, 0.095),
  matches: (p) => box(p, v3(-0.0015, 0.011, 0), v3(0.095, 0.022, 0.048)),
  cuffs: (p) => Math.min(...[-1, 1].map((s) => Math.max(Math.abs(Math.hypot(p.x - s * 0.036, p.z + 0.012) - 0.031) - 0.004, Math.abs(p.y - 0.0081) - 0.0075))),
  coin: (p) => cylinder(p, 0.032, 0.0008, 0.0078),
  card: (p) => box(p, v3(0, 0.0012, 0), v3(0.062, 0.0022, 0.092)),
  remedy: (p) => Math.min(cylinder(p, 0.0265, 0, 0.066), cylinder(p, 0.0123, 0.06, 0.112)),
};

describe.each(SEATS.map((w) => [NAMES[w], w] as const))('%s', (_, w) => {
  it.each(KINDS)('%s: reaches for it, picks it up, and nothing jumps', (kind) => {
    const f = begin(kind, w);
    const home = place(f.thing()!);
    use(f);
    f.go(0.2);
    expect(place(f.thing()!).distanceTo(home), 'the hand is not there yet').toBeLessThan(0.1);
    f.go(0.1);
    const S = kind === 'matches' ? 'L' : 'R';
    expect(f.scene.sitters[w].palm(S).at.distanceTo(place(f.thing()!)), 'the hand is there').toBeLessThan(0.12);
    f.go(0.24);
    expect(place(f.thing()!).y, 'picked up').toBeGreaterThan(TOP + 0.1);
    let before = place(f.thing()!);
    let far = 0;
    through(f, () => {
      const o = f.thing();
      if (!o?.visible) return;
      const at = place(o);
      far = Math.max(far, at.distanceTo(before));
      before = at;
    });
    expect(far, 'between two pictures').toBeLessThan(0.12);
    if (kind !== 'coin') expect(f.thing(), 'used up').toBeUndefined();
  });

  it.each(KINDS)('%s: no finger is inside it', (kind) => {
    const f = begin(kind, w);
    use(f);
    f.go(0.56);
    let [n, worst, at] = [0, 0, ''];
    through(f, () => {
      const { move } = see(f.m);
      const o = f.thing();
      if (!move || move.job !== kind || !o?.visible || move.k >= 1 || n++ % 4) return;
      const d = depth(f.scene, w, o, SOLID[kind]);
      if (d > worst) [worst, at] = [d, `along ${move.along.toFixed(2)}, k ${move.k.toFixed(2)}`];
    });
    expect(n).toBeGreaterThan(8);
    expect(worst, at).toBeLessThan(0.002);
  });

  it.each(KINDS)('%s: follows the hand, however it jumps', (kind) => {
    const f = begin(kind, w);
    use(f);
    f.go(0.9);
    const S = kind === 'matches' ? 'L' : 'R';
    const off = (): Vector3 => f.scene.sitters[w].root.getObjectByName(`hand${S}`)!.worldToLocal(place(f.thing()!, v3(0, 0.03, 0)));
    const first = off();
    let worst = 0;
    // Up and down, but never so that it is done.
    f.go(0.6, (t) => (Math.floor(t * 9) % 2 ? 0.24 : -0.24), () => { worst = Math.max(worst, off().distanceTo(first)); });
    expect(see(f.m).move, 'still at it').not.toBeNull();
    expect(worst).toBeLessThan(kind === 'cuffs' ? 0.05 : 0.02); // the rings swing
  });

  it.each(KINDS)('%s: put back, it lies where it lay', (kind) => {
    const f = begin(kind, w);
    const [home, turn] = [place(f.thing()!), f.thing()!.quaternion.clone()];
    use(f);
    f.go(0.9);
    choose(f.m, 'back');
    let [before, far] = [place(f.thing()!), 0];
    f.go(1.6, undefined, () => {
      far = Math.max(far, place(f.thing()!).distanceTo(before));
      before = place(f.thing()!);
    });
    expect(far).toBeLessThan(0.12);
    expect(place(f.thing()!).distanceTo(home)).toBeLessThan(0.003);
    expect(f.thing()!.quaternion.angleTo(turn)).toBeLessThan(0.02);
    expect(f.thing()!.visible).toBe(true);
  });

  it('the glass empties as they drink, and is full again when it is put back', () => {
    const f = begin('tea', w);
    const high = (): number => f.thing()!.children[0]!.scale.y;
    use(f);
    f.go(0.7);
    const seen: number[] = [high()];
    f.go(0.9, (t) => Math.min(1, t * 3), () => seen.push(high()));
    expect(seen[0]).toBeCloseTo(1, 2);
    expect(seen.at(-1)).toBeLessThan(0.7);
    for (let i = 1; i < seen.length; i++) expect(seen[i]).toBeLessThanOrEqual(seen[i - 1]! + 1e-6);
    choose(f.m, 'back');
    f.go(0.2);
    expect(high()).toBe(1);
  });

  it('a match burns once it was struck, its flame gets to the wick, and it is left on the table', () => {
    const f = begin('matches', w);
    use(f);
    const fire = (): Object3D => f.scene.root.getObjectByName('fire')!;
    f.go(0.8);
    expect(fire().visible).toBe(false);
    let near = Infinity;
    const { lamps } = see(f.m).seats[0]!;
    through(f, () => { if (see(f.m).move?.part === 'flame') near = Math.min(near, place(fire()).distanceTo(f.scene.wick!)); });
    expect(near).toBeLessThan(0.03);
    expect(see(f.m).seats[0]!.lamps).toBe(lamps); // all were lit
    expect(f.scene.loose.root.children.filter((o) => o.name === 'match')).toHaveLength(1);
  });

  it('the handcuffs shut on the wrists of the other one, stay there until their turn is skipped, and fall', () => {
    const f = begin('cuffs', w, { load: ['blank', 'live', 'blank', 'live', 'blank'] });
    use(f);
    const foe = f.scene.sitters[1 - w]!;
    const worn = (): Object3D[] => f.scene.root.getObjectByName(`cuffs ${1 - w}`)!.children.slice(0, 2);
    const on = (): number[] => worn().map((r, i) => (r.parent!.visible ? place(r).distanceTo(foe.wrist(SIDES[i]!).at) : 9));
    through(f, () => { if (!see(f.m).move) expect(f.thing(), 'they are not in the air as well').toBeUndefined(); });
    for (const d of on()) expect(d).toBeLessThan(0.03);
    expect(place(worn()[0]!).distanceTo(place(worn()[1]!)), 'hands together').toBeLessThan(0.3);
    choose(f.m, 'at:2');
    f.go(3);
    for (const d of on()) expect(d).toBeLessThan(0.03);
    let t = 0;
    f.go(9, (x) => byItself('pump', x % 1), () => { if (see(f.m).seats[1]!.tied === 'freed') t += 1 / 60; });
    expect(t).toBeGreaterThan(2);
    expect(worn()[0]!.parent!.visible).toBe(false);
    expect(f.scene.loose.root.children.filter((o) => o.name === 'cuffs')).toHaveLength(1);
  });

  it('a tossed coin comes down beside the gun, and tells nothing', () => {
    const all = (load: ShellKind[]): { told: string; down: boolean } => {
      const f = begin('coin', w, { load });
      use(f);
      let [told, down] = ['', false];
      through(f, () => {
        const o = f.thing();
        down ||= !!o && Math.abs(place(o).y - TOP) < 0.01 && Math.hypot(place(o).x, place(o).z) < 0.2;
        f.scene.root.traverse((x) => { if (x instanceof Mesh && x.visible) told += `${x.matrixWorld.elements.map((n) => n.toFixed(4)).join()}|`; });
        if (told.length > 4e6) told = told.slice(-1e5);
      });
      return { told, down };
    };
    const [a, b] = [all(['live', 'blank', 'live', 'blank']), all(['blank', 'live', 'live', 'blank'])];
    expect(a.down).toBe(true);
    expect(a.told === b.told, 'nothing of what is in the chamber is to be seen').toBe(true);
  });
});

describe.each(SEATS.map((w) => [NAMES[w], w] as const))('%s, with the new ones', (_, w) => {
  it('a card is turned over with the hand, and tells only the player what it told them', () => {
    const f = begin('card', w);
    use(f);
    const up = (): number => v3(0, 1, 0).transformDirection(f.thing()!.matrixWorld).y;
    f.go(0.8);
    expect(up(), 'its back').toBeGreaterThan(0.6);
    f.go(0.5, (t) => Math.min(0.78, t * 3));
    expect(up(), 'its face').toBeLessThan(-0.4);
    const face = (): string => f.thing()!.children[2]!.name;
    expect(face(), 'nobody has read it').toBe('');
    f.go(0.4, (t) => 0.78 - t * 2);
    f.go(0.5, () => 0.9);
    f.go(0.4, (t) => 0.9 - t * 3);
    const v = see(f.m);
    expect(v.used).toMatchObject({ kind: 'card' });
    const told = v.known.find((x) => x.place === v.used!.place)!;
    expect(face()).toBe(w ? '' : `${told.kind} ${told.place}`);
    if (!w) expect(up(), 'its face to the player').toBeLessThan(-0.2);
  });

  it('a glove goes on, the arm goes across the table, and what it took is used at once from the hand', () => {
    const f = begin('glove', w, { theirs: ['tea'] });
    const taken = see(f.m).seats[1]!.items[0]!.id;
    const o = (): Object3D => f.scene.root.getObjectByName(`item ${taken}`)!;
    const me = f.scene.sitters[w];
    const home = place(o());
    use(f);
    choose(f.m, `take:${taken}`);
    f.go(0.6);
    expect(me.gloved).toBe(true);
    expect(f.thing()!.visible).toBe(false);
    f.go(0.35, (t) => Math.min(0.5, t * 2));
    expect(place(o()).distanceTo(home), 'not yet').toBeLessThan(0.003);
    let far = 0;
    let before = place(o());
    const each = (): void => { far = Math.max(far, place(o()).distanceTo(before)); before = place(o()); };
    f.go(0.3, () => 0.9, each);
    expect(me.palm('R').at.distanceTo(home), 'over there').toBeLessThan(0.14);
    f.go(0.4, (t) => 0.9 - t * 1.5, each);
    expect(place(o()).distanceTo(me.palm('R').at), 'it comes along').toBeLessThan(0.1);
    f.go(0.3, (t) => 0.3 - t * 2, each);
    expect(see(f.m).seats[0]!.items.map((x) => x.id)).toEqual([taken]);
    f.go(0.45, undefined, each);
    expect(see(f.m).move).toMatchObject({ job: 'tea', id: taken });
    expect(place(o()).y, 'it is not put down').toBeGreaterThan(TOP + 0.08);
    expect(me.gloved).toBe(false);
    f.go(0.8, undefined, each);
    expect(place(o()).distanceTo(me.palm('R').at)).toBeLessThan(0.1);
    expect(far, 'between two pictures').toBeLessThan(0.12);
  });

  it('a glove that is put back leaves what it was after', () => {
    const f = begin('glove', w, { theirs: ['tea'] });
    const taken = see(f.m).seats[1]!.items[0]!.id;
    const o = (): Object3D => f.scene.root.getObjectByName(`item ${taken}`)!;
    const [home, mine] = [place(o()), place(f.thing()!)];
    use(f);
    choose(f.m, `take:${taken}`);
    f.go(1.2, (t) => Math.min(0.9, t * 2));
    f.go(0.2, () => 0.4);
    expect(place(o()).distanceTo(home)).toBeGreaterThan(0.1);
    choose(f.m, 'back');
    f.go(1.6);
    expect(place(o()).distanceTo(home)).toBeLessThan(0.003);
    expect(place(f.thing()!).distanceTo(mine)).toBeLessThan(0.003);
    expect(f.thing()!.visible).toBe(true);
    expect(f.scene.sitters[w].gloved).toBe(false);
  });

  it('a remedy fizzes more with each shake, is drunk, and only then the lamps change', () => {
    const f = begin('remedy', w);
    use(f);
    const foam = (): number => f.scene.root.getObjectByName('foam')?.scale.x ?? 0;
    f.go(0.7);
    const seen = [foam()];
    let [lowest, before] = [9, 0];
    const mouth = v3(0, w ? 1.15 : 1.29, w ? -0.665 : 0.71);
    through(f, () => {
      const { move } = see(f.m);
      if (move && move.k < 1 && move.k > before) { before = move.k; seen.push(foam()); }
      if (f.scene.burning[w] === 4 && f.thing()) lowest = Math.min(lowest, place(f.thing()!, v3(0, 0.112, 0)).distanceTo(mouth));
    });
    expect(seen.length).toBeGreaterThan(4);
    for (let i = 1; i < seen.length; i++) expect(seen[i]).toBeGreaterThanOrEqual(seen[i - 1]!);
    expect(seen.at(-1)).toBeGreaterThan(seen[0]! + 0.3);
    expect(lowest, 'at the mouth before anything happens').toBeLessThan(0.05);
    expect(f.scene.loose.root.children.filter((o) => o.name === 'cork')).toHaveLength(1);
  });
});

describe('after the tea', () => {
  it('the gun is in the hands when it is pumped, and the shell flies out of it', () => {
    const f = begin('tea', 0);
    use(f);
    let open = false;
    through(f, () => {
      const v = see(f.m);
      if (v.move?.job === 'pump') f.m.input(0, { kind: 'reach', along: -1 });
      if (open || v.spent === 0) return;
      open = true;
      expect(f.scene.hold.by).toBe(0);
      expect(f.scene.hold.k).toBeGreaterThan(0.9);
    });
    expect(open).toBe(true);
  });
});

