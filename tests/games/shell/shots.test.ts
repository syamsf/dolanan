import { Box3, type Mesh, type MeshStandardMaterial, type Object3D, Vector3 } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CharmId } from '../../../src/games/shell/charms.ts';
import type { ShellMatch, ShellView } from '../../../src/games/shell/match.ts';
import type { GameEvent } from '../../../src/core/game.ts';
import { planOf } from '../../../src/games/shell/render/plan.ts';
import { ShellScene } from '../../../src/games/shell/render/scene.ts';
import { TOP } from '../../../src/games/shell/render/sitter.ts';
import { shell } from '../../../src/games/shell/render/things.ts';
import type { ItemKind, Look } from '../../../src/games/shell/rules.ts';
import { film, frame, place, sees, shells, v3, wait } from './film.ts';
import { choose, night, phase, run, see, turnOf } from './play.ts';

afterEach(() => vi.unstubAllGlobals());

const LOOKS: readonly Look[] = ['live', 'blank', 'gold', 'salt', 'honey', 'echo'];
const named = (scene: ShellScene, of: RegExp): Object3D[] => { const l: Object3D[] = []; scene.root.traverseVisible((o) => { if (of.test(o.name)) l.push(o); }); return l; };
const color = (o: Object3D): string => ((o as Mesh).material as MeshStandardMaterial).color.getHexString();
type Setup = Parameters<typeof night>[0] & object;
const set = (o: Setup): ShellMatch => night({ lamps: 4, things: [[[], []]], ...o });
/** The bits in the air that came just now, by colour. */
const bits = (scene: ShellScene): string[] => (scene.air as unknown as { bits: { bit: { color: { getHexString(): string } } }[] }).bits.map((b) => b.bit.color.getHexString());
const dark = (scene: ShellScene): number => (scene as unknown as { room: { duck: number } }).room.duck;

describe('six kinds of shells', () => {
  it('are as long and as thick, so that each goes into the gun, and each has a shape of its own', () => {
    const size = (l: Look): Vector3 => new Box3().setFromObject(shell(l), true).getSize(v3(0, 0, 0));
    const want = size('live');
    const shape = (l: Look): string => JSON.stringify(shell(l).children.map((o) => [(o as Mesh).geometry.type, +o.position.y.toFixed(3)]));
    for (const l of LOOKS) {
      expect(Math.abs(size(l).y - want.y), l).toBeLessThan(0.0015);
      expect(size(l).x, l).toBeLessThan(want.x + 0.002);
    }
    expect(new Set(LOOKS.map(shape)).size).toBe(6);
    expect(new Set(LOOKS.map((l) => color(shell(l).children[0]!))).size).toBe(6);
  });
  it('nine of them lie on the table and none in another, all to be seen, and he loads them black', () => {
    const [scene, m] = [new ShellScene(), set({ load: [['gold', 'live', 'live', 'live', 'blank', 'blank', 'blank', 'blank', 'honey']] })];
    let looked = 0;
    film(scene, m, phase('gather'), (v, c) => {
      if (v.phase.name !== 'drop' || v.phase.t < 2) return;
      const all = shells(scene);
      expect(all.map((o) => o.userData.kind as string).sort()).toEqual([...v.shown].sort());
      if (looked++ % 20) return;
      const along = (o: Object3D): Vector3[] => Array.from({ length: 9 }, (_, i) => place(o, v3(0, -0.027 + i * 0.00675, 0)));
      all.forEach((a, i) => {
        expect(sees(c, place(a))).toBe(true);
        for (const b of all.slice(i + 1)) expect(Math.min(...along(a).flatMap((p) => along(b).map((q) => p.distanceTo(q))))).toBeGreaterThan(0.043);
      });
    });
    expect(looked).toBeGreaterThan(40);
    const seen = new Set<string>();
    film(scene, m, turnOf(0), () => { if (scene.loading.ball.visible) seen.add(color(scene.loading.ball.children.find((o) => o.visible)!.children[0]!)); });
    expect([...seen]).toEqual([color(shell('dark').children[0]!)]);
  });
  it.each<[Look[]]>([[['live', 'blank', 'live']], [['live', 'blank', 'salt']], [['live', 'live', 'live', 'live', 'blank', 'blank', 'blank', 'blank', 'echo']]])('each is seen going in, once, with a click while the gun is still in his hand: %j', (load) => {
    for (const run of [{}, { round: 3, masks: ['fog'] }] as const) {
      const [scene, m] = [new ShellScene(), set({ load: [load], run })];
      let [seen, was, shut] = [0, false, Infinity];
      const clicks: number[] = [];
      film(scene, m, phase('fill'));
      for (let i = 0; i < 60 * 20 && see(m).phase.name === 'fill'; i++) {
        const heard: GameEvent[] = [];
        frame(scene, m, 60, heard);
        const v = see(m);
        const now = scene.loading.ball.visible;
        if (now && !was) seen++;
        was = now;
        if (heard.some((e) => e.type === 'fx' && e.name === 'in')) { clicks.push(v.phase.t); expect(planOf(v).held).toEqual({ by: 1, how: 'loading' }); }
        if (v.phase.name === 'fill' && planOf(v).held === null) shut = Math.min(shut, v.phase.t);
      }
      expect([seen, clicks.length]).toEqual([load.length, load.length]);
      expect(shut).toBeGreaterThan(clicks.at(-1)!);
    }
  });
  it('fly out as what they were, and an own one is still there on the rail', () => {
    for (const sort of ['gold', 'salt', 'honey', 'echo'] as const) {
      const [scene, m] = [new ShellScene(), set({ load: [[sort, 'blank', 'live', 'blank']], run: { own: ['salt', 'honey', 'echo'] } })];
      film(scene, m, turnOf(0));
      choose(m, 'at:0');
      film(scene, m, (v) => v.spent === 1);
      expect(shells(scene).map((o) => o.userData.kind)).toEqual([sort]);
      expect(named(scene, /^own shell/)).toHaveLength(3);
    }
  });
});

describe('what a shot looks like', () => {
  const fired = (sort: Look, at: 0 | 2, sec: number, o: Setup = {}) => {
    const [scene, m] = [new ShellScene(), set({ load: [[sort, 'blank', 'live', 'blank']], things: [[['tea'], ['saw', 'coin']]], seats: [{ lamps: 2 }, { lamps: 2 }], ...o })];
    film(scene, m, turnOf(0));
    film(scene, m, wait(0.5));
    choose(m, `at:${at}`);
    film(scene, m, phase('shot'));
    const c = film(scene, m, wait(sec));
    return { scene, m, c };
  };
  it('gold: a harder bang, and it glitters', () => {
    const [gold, live] = [fired('gold', 2, 0.05).scene, fired('live', 2, 0.05).scene];
    expect(gold.hold.recoil).toBeGreaterThan(live.hold.recoil * 1.2);
    expect(bits(gold)).toContain('ffc83a');
    expect(bits(live)).not.toContain('ffc83a');
  });
  it.each([2, 0] as const)('salt at %i: a white cloud and no flash, and the thing goes across', (at) => {
    const { scene, m } = fired('salt', at, 0.1);
    expect(bits(scene).filter((c) => c === 'f4f2ff').length).toBeGreaterThan(10);
    expect(dark(scene)).toBe(0);
    expect(dark(fired('live', at, 0.1).scene), 'as it is with a live one').toBeGreaterThan(0.3);
    film(scene, m, wait(1.5));
    const to = at === 2 ? 0 : 1;
    const { items } = see(m).seats[to]!;
    expect(items).toHaveLength(at === 2 ? 2 : 3);
    for (const { id } of items) expect(Math.sign(place(scene.root.getObjectByName(`item ${id}`)!).z), `${id}`).toBe(to ? -1 : 1);
  });
  it.each([2, 0] as const)('honey at %i: golden smoke, and a lamp takes fire where the camera can see it', (at) => {
    const { scene, m } = fired('honey', at, 0.1);
    expect(bits(scene).filter((c) => c === 'ffb52e').length).toBeGreaterThan(5);
    expect(scene.burning).toEqual(at === 2 ? [2, 3] : [3, 2]);
    const c = film(scene, m, wait(1.1));
    expect(see(m).phase.name).toBe('shot');
    const [lamp] = named(scene, new RegExp(`^lamp ${at / 2} 2$`));
    expect(sees(c, place(lamp!))).toBe(true);
  });
  it('an echo: a ring, and the gun gleams until the next shot', () => {
    const { scene, m } = fired('echo', 0, 0.1);
    const ring = (): number => named(scene, /^ring$/)[0]?.scale.x ?? 0;
    const small = ring();
    film(scene, m, wait(0.4));
    expect(small).toBeGreaterThan(0);
    expect(ring()).toBeGreaterThan(small * 2);
    film(scene, m, turnOf(0));
    film(scene, m, wait(1));
    expect([ring(), named(scene, /^gleam$/).length]).toEqual([0, 1]);
    choose(m, 'at:2');
    film(scene, m, phase('pump'));
    film(scene, m, wait(0.4));
    expect(named(scene, /^gleam$/)).toEqual([]);
  });
  it('without movement there is no ring that grows', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: () => {} }));
    const { scene, m } = fired('echo', 0, 0.1);
    const was = named(scene, /^ring$/)[0]?.scale.x;
    film(scene, m, wait(0.3));
    expect(named(scene, /^ring$/)[0]?.scale.x).toBe(was);
  });
});

describe('what he holds out', () => {
  const tempted = (id: CharmId = 'gerhana', charms: CharmId[] = ['kendang']) => {
    const [scene, m] = [new ShellScene(), set({ lamps: 1, load: [['live', 'blank']], tempt: id, run: { charms: charms.map((x) => ({ id: x, grown: 0 })) } })];
    film(scene, m, turnOf(0));
    choose(m, 'at:2');
    film(scene, m, phase('bargain'));
    return { scene, m };
  };
  const offer = (scene: ShellScene): Object3D | undefined => named(scene, /^offer$/)[0];
  it.each(['gerhana', 'sumur', 'lintah'] as const)('hangs from his hand, in the middle of the picture: %s', (id) => {
    const { scene, m } = tempted(id);
    film(scene, m, wait(1.2));
    let [n, on] = [0, 0];
    film(scene, m, wait(2), (_, c) => {
      const o = offer(scene)!;
      expect(o.getObjectByName(`charm ${id}`)).toBeDefined();
      expect(place(o).distanceTo(scene.sitters[1].palm('R').at)).toBeLessThan(0.005);
      expect(sees(c, place(o)) && sees(c, place(o, v3(0, -0.12, 0)))).toBe(true);
      n++;
      on += Number(place(o, v3(0, -0.12, 0)).y > TOP);
    });
    expect([n > 100, on]).toEqual([true, n]);
  });
  it('goes to the rail when it is taken', () => {
    const { scene, m } = tempted();
    film(scene, m, wait(1.2));
    const from = place(offer(scene)!);
    choose(m, 'yes');
    let nearer = Infinity;
    film(scene, m, phase('stall'), () => { const o = offer(scene); if (o) nearer = Math.min(nearer, place(o).distanceTo(v3(-0.5, TOP + 0.27, 0.3))); });
    expect(from.distanceTo(v3(-0.5, TOP + 0.27, 0.3))).toBeGreaterThan(0.8);
    expect(nearer).toBeLessThan(0.15);
    expect(offer(scene)).toBeUndefined();
    choose(m, 'leave'); run(m, 0.7); choose(m, 'leave');
    film(scene, m, turnOf(0));
    expect(named(scene, /^charm /).map((o) => o.name)).toEqual(['charm kendang', 'charm gerhana']);
  });
  it('is on the rail before he is at the stall, and not there twice', () => {
    const { scene, m } = tempted();
    film(scene, m, wait(1.2));
    choose(m, 'yes');
    let last = 0;
    film(scene, m, phase('stall'), () => { const n = named(scene, /^charm gerhana$/).length; expect(n).toBe(1); last = n; });
    expect(last).toBe(1);
  });
  it('goes back into his jacket when it is not', () => {
    const { scene, m } = tempted();
    film(scene, m, wait(1.2));
    choose(m, 'no');
    let [end, size] = [v3(0, 0, 0), 9];
    film(scene, m, phase('stall'), () => { const o = offer(scene); if (o) [end, size] = [place(o), o.scale.x]; });
    const chest = place(scene.sitters[1].root.getObjectByName('chest')!);
    expect(end.distanceTo(chest)).toBeLessThan(0.32);
    expect(size, 'it is small where it goes').toBeLessThan(0.8);
    expect(named(scene, /gerhana/)).toEqual([]);
  });
});

describe('the rail', () => {
  it('has the own shells at its foot, also without a charm, and nothing touches', () => {
    for (const charms of [[], ['kendang', 'gong', 'payon', 'korek', 'batik']] as CharmId[][]) {
      const [scene, m] = [new ShellScene(), set({ load: [['live', 'blank']], run: { round: 2, own: ['salt', 'honey', 'echo'], charms: charms.map((id) => ({ id, grown: 0 })) } })];
      vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: () => {} }));
      let seen = 0;
      film(scene, m, (v: ShellView) => v.phase.name !== 'round', (v, c) => {
        if (v.phase.t < 1.9) return;
        seen++;
        const own = named(scene, /^own shell/);
        expect(own).toHaveLength(3);
        for (const o of own) expect(sees(c, place(o))).toBe(true);
        const boxes = [...own, ...named(scene, /^charm /)].map((o) => new Box3().setFromObject(o, true));
        for (const b of boxes.slice(0, 3)) expect(Math.abs(b.min.y - TOP)).toBeLessThan(0.004);
        const inv = own[0]!.parent!.matrixWorld.clone().invert();
        const flat = [...own, ...named(scene, /^charm /)].map((o) => { const b = new Box3(); o.traverse((x) => { if ((x as Mesh).isMesh) { (x as Mesh).geometry.computeBoundingBox(); b.union((x as Mesh).geometry.boundingBox!.clone().applyMatrix4(inv.clone().multiply(x.matrixWorld))); } }); return b; });
        flat.forEach((a, i) => { if (i < 3) for (const [j, b] of flat.slice(i + 1).entries()) expect(a.intersectsBox(b), `${i} ${i + 1 + j} ${JSON.stringify([a, b])}`).toBe(false); });
      });
      expect(seen).toBeGreaterThan(5);
    }
  });
});

it('no more than 450 things are drawn with all of it on the table', () => {
  const many: ItemKind[] = ['tea', 'saw', 'coin', 'card', 'matches', 'magnifier', 'cuffs', 'glove', 'remedy', 'mirror', 'cracker', 'driver', 'shaker', 'spare', 'oil', 'dice', 'bag', 'carbon', 'chili', 'doll'];
  const [scene, m] = [new ShellScene(), set({ load: [['echo', 'gold', 'live', 'live', 'live', 'blank', 'blank', 'blank', 'blank']], things: [[many, many]], run: { own: ['echo', 'echo', 'echo'], charms: (['kendang', 'gong', 'payon', 'korek', 'gerhana'] as const).map((id) => ({ id, grown: 0 })) } })];
  let most = 0;
  const count = (): void => { let n = 0; scene.root.traverseVisible((o) => { if ((o as Mesh).isMesh || 'isSprite' in o) n += Array.isArray((o as Mesh).material) ? ((o as Mesh).material as unknown[]).length : 1; }); most = Math.max(most, n); };
  film(scene, m, turnOf(0), count);
  choose(m, 'at:0');
  film(scene, m, turnOf(0), count);
  choose(m, 'at:2');
  film(scene, m, (v) => v.spent === 2, count);
  frame(scene, m);
  console.log('drawn', most);
  expect(most).toBeLessThan(450);
});
