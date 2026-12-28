import { Box3, Mesh, Vector3, type Material, type Object3D } from 'three';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Charm, CharmId } from '../../../src/games/shell/charms.ts';
import type { ShellMatch, ShellView } from '../../../src/games/shell/match.ts';
import { ITEMS } from '../../../src/games/shell/rules.ts';
import { Rack } from '../../../src/games/shell/render/rack.ts';
import { ShellScene } from '../../../src/games/shell/render/scene.ts';
import { Stall } from '../../../src/games/shell/render/stall.ts';
import type { Good, Ware } from '../../../src/games/shell/stall.ts';
import { film, frame, sees, wait } from './film.ts';
import { does, table } from './pair.ts';
import { choose, night, phase, see, turnOf, until } from './play.ts';
import { TV, at, from, named, people, slots } from './round.ts';

afterEach(() => vi.unstubAllGlobals());

const hung = (...ids: CharmId[]): Charm[] => ids.map((id) => ({ id, grown: 0 }));
/** A match whose player has just come to the stall, and its picture. */
function atStall(run: object = {}): [ShellScene, ShellMatch] {
  const m = night({ seed: 3, lamps: 1, load: [['live', 'blank']], things: [[[], []]], run: { pot: 5000, ...run } });
  until(m, turnOf(0));
  choose(m, 'at:2');
  until(m, phase('stall'));
  const scene = new ShellScene();
  film(scene, m, wait(2.5));
  return [scene, m];
}
const goodOf = (scene: ShellScene | Stall, id: number): Object3D => scene.root.getObjectByName(`good ${id}`)!;
const goods = (scene: ShellScene): Object3D[] => { const all: Object3D[] = []; scene.root.traverseVisible((o) => { if (o.name.startsWith('good ')) all.push(o); }); return all; };
const body = (o: Object3D): Object3D => o.getObjectByName('body')!;
const tag = (o: Object3D): string => o.getObjectByName('tag')!.userData.text as string;
/** So many times the graphics card is asked to draw, without shadows. */
function drawn(scene: ShellScene): number {
  let n = 0;
  scene.root.traverseVisible((o) => { if (o instanceof Mesh || 'isSprite' in o) n++; });
  return n;
}
const id = (v: ShellView, kind: Ware['kind'], nth = 0): number => v.stall!.goods.filter((g) => g.ware.kind === kind)[nth]!.id;

describe('the night cart', () => {
  it('lights up when the stall opens, with all that is for sale, and is gone after it', () => {
    const [scene, m] = atStall();
    expect(scene.stall.lit).toBeGreaterThan(0.95);
    expect(goods(scene).map((g) => g.name).sort()).toEqual(see(m).stall!.goods.map((g) => `good ${g.id}`).sort());
    choose(m, 'leave');
    film(scene, m, wait(2));
    expect(goods(scene)).toEqual([]);
    expect(scene.stall.root.visible).toBe(false);
  });
  it('has a shape for each ware, and no two stand in each other', () => {
    const stall = new Stall();
    const wares: Ware[] = [...ITEMS.map((what): Ware => ({ kind: 'item', what })), ...(['salt', 'honey', 'echo'] as const).map((what): Ware => ({ kind: 'shell', what }))];
    wares.forEach((ware, i) => {
      const goods: Good[] = [
        ...(['kendang', 'gong', 'cermin'] as const).map((what, k): Good => ({ id: 100 * i + k, ware: { kind: 'charm', what }, price: 100, sold: false })),
        { id: 100 * i + 3, ware: ware.kind === 'shell' ? { kind: 'item', what: 'saw' } : ware, price: 100, sold: false }, { id: 100 * i + 4, ware: { kind: 'lamp', what: 'lamp' }, price: 300, sold: false }, { id: 100 * i + 5, ware: ware.kind === 'shell' ? ware : { kind: 'shell', what: 'honey' }, price: 100, sold: false },
      ];
      stall.reset();
      for (let t = 0; t < 180; t++) stall.update({ goods, focus: null }, 1 / 60, true, 'en');
      stall.root.updateMatrixWorld(true);
      const boxes = goods.map((g) => {
        const b = new Box3();
        const inv = stall.root.matrixWorld.clone().invert(); // along the counter
        body(goodOf(stall, g.id)).traverse((o) => { if (o instanceof Mesh) b.union(new Box3().setFromObject(o, true).applyMatrix4(inv)); });
        return b;
      });
      for (const b of boxes) expect(b.isEmpty()).toBe(false);
      const [item, lamp, own] = [boxes[3]!, boxes[4]!, boxes[5]!];
      expect(item.min.y, 'on the counter, not in it').toBeGreaterThan(0.92);
      for (const [a, b] of [[item, lamp], [item, own], [own, lamp]] as const) expect(a.intersectsBox(b), JSON.stringify(ware)).toBe(false);
      const tags = goods.slice(3).map((g) => new Box3().setFromObject(goodOf(stall, g.id).getObjectByName('tag')!, true).applyMatrix4(stall.root.matrixWorld.clone().invert())).sort((a, b) => a.min.x - b.min.x);
      for (const n of [0, 1]) expect(tags[n]!.max.x, 'the cards beside each other').toBeLessThan(tags[n + 1]!.min.x + 0.001);
    });
  });
  it('what is looked at comes nearer, and goes back', () => {
    const [scene, m] = atStall();
    const good = id(see(m), 'charm');
    const z = (): number => body(goodOf(scene, good)).position.z;
    const was = z();
    choose(m, `good:${good}`);
    const c = film(scene, m, wait(0.8));
    expect(z()).toBeGreaterThan(was + 0.05);
    expect(c.fov, 'and the camera closer').toBeLessThan(50);
    choose(m, `good:${id(see(m), 'lamp')}`);
    film(scene, m, wait(0.8));
    expect(z()).toBeLessThan(was + 0.01);
  });
  it('what is bought flies to the player, and its tag says so in the language of the screen', () => {
    const [scene, m] = atStall();
    const good = id(see(m), 'charm');
    expect(tag(goodOf(scene, good))).toMatch(/^\d/);
    choose(m, `good:${good}`);
    film(scene, m, wait(0.5));
    choose(m, 'buy');
    film(scene, m, wait(1.2));
    expect(body(goodOf(scene, good)).visible).toBe(false);
    expect(tag(goodOf(scene, good))).toBe('Sold');
    const stall = new Stall();
    const v = see(m);
    stall.update({ goods: v.stall!.goods, focus: null }, 1 / 60, true, 'id');
    expect(tag(goodOf(stall, good))).toBe('Laku');
  });
  it('something free says so', () => {
    const stall = new Stall();
    const goods: Good[] = [{ id: 1, ware: { kind: 'charm', what: 'gong' }, price: 0, sold: false }, { id: 2, ware: { kind: 'charm', what: 'batik' }, price: 1250, sold: false }];
    stall.update({ goods, focus: null }, 1 / 60, true, 'id');
    expect([1, 2].map((n) => tag(goodOf(stall, n)))).toEqual(['Gratis', '1.250']);
  });
  it('other things sweep the rest off, and the lamp stays where it is', () => {
    const [scene, m] = atStall();
    const lamp = goodOf(scene, id(see(m), 'lamp'));
    const old = see(m).stall!.goods.filter((g) => g.ware.kind !== 'lamp').map((g) => g.id);
    choose(m, 'fresh');
    film(scene, m, wait(1.5));
    for (const x of old) expect(goodOf(scene, x)).toBeUndefined();
    expect(goodOf(scene, id(see(m), 'lamp'))).toBe(lamp);
    expect(goods(scene)).toHaveLength(see(m).stall!.goods.length);
  });
  it('lets go of the price cards with the goods', () => {
    const stall = new Stall();
    const good = (n: number): Good => ({ id: n, ware: { kind: 'lamp', what: 'lamp' }, price: 300, sold: false });
    let freed = 0;
    for (let n = 1; n < 6; n++) {
      for (let i = 0; i < 90; i++) stall.update({ goods: [good(n)], focus: null }, 1 / 60, false, 'en');
      const card = goodOf(stall, n).getObjectByName('tag') as Mesh;
      (card.material as Material).addEventListener('dispose', () => { freed++; });
    }
    expect(freed).toBe(4);
    stall.reset();
    expect(freed).toBe(5);
  });
  it('is not drawn together with the table, and in few parts', () => {
    const [scene, m] = atStall({ charms: hung('kendang', 'kentongan', 'kelereng', 'kerupuk', 'gong') });
    expect(drawn(scene)).toBeLessThan(200);
    expect(scene.sitters[1].root.visible).toBe(false);
    choose(m, 'leave');
    let most = 0;
    film(scene, m, turnOf(0), () => { most = Math.max(most, drawn(scene)); });
    expect(most, 'on the way back').toBeLessThan(450);
    expect(scene.sitters[1].root.visible).toBe(true);
  });
  it('without movement nothing swings', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    const [scene, m] = atStall();
    const turns = (): string => JSON.stringify(goods(scene).map((g) => { const o = body(g); return [...o.position.toArray(), o.rotation.x, o.rotation.y, o.rotation.z].map((x) => x.toFixed(4)); }));
    const was = turns();
    film(scene, m, wait(0.7));
    expect(turns()).toBe(was);
  });
  it('a match that is paused there stands still, and the next one begins without it', () => {
    const [scene, m] = atStall();
    scene.cut();
    const next = night({ seed: 4 });
    frame(scene, next);
    expect(scene.stall.root.visible).toBe(false);
    expect(goods(scene)).toEqual([]);
    expect(m.view.winner).toBeNull();
  });
});

describe('the rail', () => {
  it('holds five beside each other, in the order they work in', () => {
    const rack = new Rack();
    rack.root.rotation.set(0, 0, 0);
    const five: CharmId[] = ['kendang', 'kentongan', 'cermin', 'gong', 'sisa'];
    const order = (): string[] => rack.root.children.filter((o) => o.name.startsWith('charm ')).sort((a, b) => a.position.x - b.position.x).map((o) => o.name.slice(6));
    rack.hang(five);
    rack.update(0, 1 / 60, true);
    expect(order()).toEqual(five);
    rack.root.updateMatrixWorld(true);
    const boxes = five.map((c) => new Box3().setFromObject(rack.root.getObjectByName(`charm ${c}`)!, true));
    for (let i = 1; i < 5; i++) expect(boxes[i]!.min.x).toBeGreaterThan(boxes[i - 1]!.max.x);
    rack.hang(['kentongan', 'kendang', 'cermin', 'gong', 'sisa']);
    expect(order().slice(0, 2)).toEqual(['kentongan', 'kendang']);
  });
  it('the mirror hops together with the one it copies', () => {
    const rack = new Rack();
    rack.hang(['kendang', 'cermin', 'gong']);
    rack.hop('cermin');
    for (let i = 0; i < 12; i++) rack.update(0, 1 / 60, true);
    const high = (c: CharmId): number => rack.root.getObjectByName(`charm ${c}`)!.getWorldScale(new Vector3()).x;
    expect(high('gong')).toBeCloseTo(high('cermin'));
    expect(high('gong')).toBeGreaterThan(high('kendang') * 1.2);
  });
});

describe('among friends', () => {
  beforeAll(people, 60_000);
  const names = ['Ann', 'Budi', 'Cici', 'Dedi'];
  /** Round one is over, and everyone is at the stall; `keys`: who plays at a keyboard. */
  function atMarket(n: 2 | 3 | 4, keys: number[] = [], view = TV): [ShellScene, ShellMatch] {
    const m = table(n, { special: true, seed: 5, lamps: 1, load: [['live', 'live', 'live', 'live']], things: [slots(n).map(() => [])], keys });
    const scene = from(view);
    film(scene, m, (v) => v.phase.name === 'stall' || (v.phase.name === 'turn' && !v.move));
    for (let i = 0; i < 5 && see(m).phase.name !== 'stall'; i++) {
      const v = see(m);
      const slot = v.up;
      does(m, slot, `at:${v.seats.find((s) => s.slot !== slot && s.lamps > 0)!.slot}`);
      film(scene, m, (x) => x.phase.name === 'stall' || (x.phase.name === 'turn' && x.up !== slot && !x.move));
    }
    film(scene, m, wait(2.5));
    expect(see(m).phase.name).toBe('stall');
    return [scene, m];
  }
  const lanterns = (scene: ShellScene): Object3D[] => named(scene, /^lantern \d$/);
  const burns = (o: Object3D): boolean => o.userData.on as boolean;
  it.each([2, 3, 4] as const)('%i each have a lantern with their name in their colour, which is lit once they are ready', (n) => {
    const [scene, m] = atMarket(n);
    const c = frame(scene, m);
    expect(scene.stall.lit).toBeGreaterThan(0.95);
    expect(lanterns(scene).map((o) => o.getObjectByName('tag')!.userData.text)).toEqual(names.slice(0, n));
    expect(new Set(lanterns(scene).map((o) => o.userData.dye)).size).toBe(n);
    for (const o of lanterns(scene)) expect(sees(c, at(o)), 'to be seen').toBe(true);
    expect(lanterns(scene).map(burns)).toEqual(slots(n).map(() => false));
    does(m, 1, 'leave');
    film(scene, m, wait(0.5));
    expect(lanterns(scene).map(burns)).toEqual(slots(n).map((s) => s === 1));
    does(m, 1, 'leave'); // not yet after all
    film(scene, m, wait(0.5));
    expect(lanterns(scene).map(burns)).toEqual(slots(n).map(() => false));
  });
  it('what is on the phones lies under cloths here, and nobody can see what it is', () => {
    const [scene] = atMarket(4);
    expect(goods(scene)).toEqual([]);
    expect(named(scene, /^covered$/)).toHaveLength(4);
  });
  it('who plays at the keyboard sees their goods, four on the counter and two above, and none in another or in a lantern', () => {
    const [scene, m] = atMarket(2, [0]);
    expect(see(m).stall!.goods).toHaveLength(6);
    expect(goods(scene)).toHaveLength(6);
    expect(named(scene, /^covered$/)).toEqual([]);
    const c = frame(scene, m);
    for (const o of goods(scene)) expect(sees(c, at(o.getObjectByName('tag')!)), o.name).toBe(true);
    scene.stall.root.rotation.y = 0; // along the counter
    scene.root.updateMatrixWorld(true);
    const boxes = [...goods(scene), ...lanterns(scene)].map((o) => [o.name, new Box3().setFromObject(o, true)] as const);
    boxes.forEach(([a, x], i) => { for (const [b, y] of boxes.slice(i + 1)) expect(Math.min(x.max.x - y.min.x, y.max.x - x.min.x) > 0.035 && x.intersectsBox(y), `${a} in ${b}`).toBe(false); });
  });
  it('whoever does not play the next round has no lantern, and the others keep their colours', () => {
    const [scene, m] = atMarket(4);
    const colours = lanterns(scene).map((o) => o.userData.dye as string);
    const v = see(m);
    scene.update({ ...v, market: { ...v.market!, there: [0, 2, 3] } }, 1 / 60);
    expect(lanterns(scene).map((o) => o.userData.dye)).toEqual([colours[0], colours[2], colours[3]]);
  });
  it('close to one of the goods no lantern hangs before the points', () => {
    const [scene, m] = atMarket(2, [0]);
    does(m, 0, `good:${see(m).stall!.goods[0]!.id}`);
    film(scene, m, wait(0.3));
    expect(lanterns(scene)).toEqual([]);
    does(m, 0, 'leave');
    film(scene, m, wait(0.3));
    expect(lanterns(scene)).toHaveLength(2);
  });
  it('is gone, lanterns and all, when the next round begins; and against Dalang there are none', () => {
    const [scene, m] = atMarket(3);
    for (const s of slots(3)) does(m, s, 'leave');
    film(scene, m, (v) => v.phase.name === 'turn');
    expect([scene.stall.root.visible, lanterns(scene).length]).toEqual([false, 0]);
    const [alone] = atStall();
    expect([lanterns(alone).length, named(alone, /^covered$/).length]).toEqual([0, 0]);
  });
  it('no more than 450 calls', () => {
    const [scene] = atMarket(4);
    expect(drawn(scene)).toBeLessThan(225);
  });
});
