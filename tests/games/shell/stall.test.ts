import { describe, expect, it } from 'vitest';
import { createRng } from '../../../src/core/rng.ts';
import { BLACK, CHARMS, type CharmId } from '../../../src/games/shell/charms.ts';
import { FULL, type Special } from '../../../src/games/shell/rules.ts';
import { goOn, newRun, type Run } from '../../../src/games/shell/run.ts';
import { buy, cannot, change, freshPrice, move, openStall, PRICE, priceOf, sell, sellPrice, type Good } from '../../../src/games/shell/stall.ts';

const rng = createRng(1);
function visit(o: { pot?: number; charms?: CharmId[]; night?: number; gift?: boolean; seed?: number } = {}): Run {
  const r = newRun(createRng(o.seed ?? 1));
  r.pot = o.pot ?? 10_000;
  r.night = o.night ?? 1;
  r.charms = (o.charms ?? []).map((id) => ({ id, grown: 0 }));
  openStall(r, o.gift ?? false, createRng((o.seed ?? 1) + 50));
  return r;
}
const goods = (r: Run, kind?: string): Good[] => r.stall!.goods.filter((g) => !kind || g.ware.kind === kind);
const first = (r: Run, kind: string): Good => goods(r, kind)[0]!;

describe('what is for sale', () => {
  it('three charms that one does not have, a thing, a shell and a lamp', () => {
    for (let seed = 0; seed < 200; seed++) {
      const r = visit({ seed, charms: ['kendang', 'gong'] });
      const charms = goods(r, 'charm').map((g) => g.ware.what);
      expect([charms.length, new Set(charms).size, goods(r, 'item').length, goods(r, 'shell').length, goods(r, 'lamp').length, goods(r).length]).toEqual([3, 3, 1, 1, 1, 6]);
      expect(BLACK as readonly string[]).not.toContain(charms[0]);
      expect(charms).not.toContain('kendang');
      expect(charms).not.toContain('gong');
    }
  });
  it('costs half as much again each night', () => {
    expect([1, 2, 3].map((night) => priceOf({ kind: 'charm', what: 'kendang' }, night))).toEqual([1, 1.5, 2.25].map((k) => Math.round((PRICE.kendang * k) / 10) * 10));
    expect(priceOf({ kind: 'lamp', what: 'lamp' }, 1)).toBe(PRICE.lamp);
    expect(priceOf({ kind: 'item', what: 'tea' }, 1)).toBe(PRICE.item);
    expect((['salt', 'honey', 'echo'] as const).map((what) => priceOf({ kind: 'shell', what }, 1))).toEqual([PRICE.salt, PRICE.honey, PRICE.echo]);
    for (const id of CHARMS) expect(PRICE[id]).toBeGreaterThanOrEqual(100);
  });
  it('one charm is a gift after a boss, and stays when the others change', () => {
    const r = visit({ gift: true });
    const [gift, ...others] = goods(r, 'charm');
    expect([gift!.price, others.every((g) => g.price > 0)]).toEqual([0, true]);
    change(r, rng);
    expect([goods(r, 'charm')[0], goods(r, 'charm').length]).toEqual([gift, 3]);
    expect(goods(r, 'charm').map((g) => g.id)).not.toContain(others[0]!.id);
  });
});

describe('other things', () => {
  it('cost more each time, and at the next visit no more than at first', () => {
    const r = visit();
    const costs = [1, 2, 3].map(() => { const was = r.pot; expect(change(r, rng)).toBe(true); return was - r.pot; });
    expect(costs).toEqual([PRICE.fresh, PRICE.fresh * 2, PRICE.fresh * 3]);
    openStall(r, false, rng);
    expect(freshPrice(r)).toBe(PRICE.fresh);
  });
  it('are not to be had without the points', () => {
    const r = visit({ pot: PRICE.fresh - 1 });
    const was = structuredClone(r);
    expect(change(r, rng)).toBe(false);
    expect(r).toEqual(was);
  });
  it('do not bring a second lamp', () => {
    const r = visit();
    expect(buy(r, first(r, 'lamp').id, 0)).not.toBeNull();
    change(r, rng);
    expect(goods(r, 'lamp')).toMatchObject([{ sold: true }]);
    expect(r.bought.lamp).toBe(true);
  });
});

describe('buying', () => {
  it('costs its price, once', () => {
    const r = visit();
    const g = first(r, 'charm');
    expect(buy(r, g.id, 0)).toMatchObject({ id: g.id, sold: true });
    expect([r.pot, r.charms]).toEqual([10_000 - g.price, [{ id: g.ware.what, grown: 0 }]]);
    expect(buy(r, g.id, 0)).toBeNull();
    expect([r.pot, r.charms.length]).toEqual([10_000 - g.price, 1]);
    expect(buy(r, 999, 0)).toBeNull();
  });
  it('puts a thing aside for the next round', () => {
    const r = visit();
    const g = first(r, 'item');
    buy(r, g.id, 0);
    expect(r.bought.things).toEqual([g.ware.what]);
  });
  it('puts a shell with one\u2019s own, three at most, also of one kind', () => {
    const r = visit();
    for (const n of [1, 2, 3]) {
      const g = first(r, 'shell');
      expect(cannot(r, g.id, 0)).toBeNull();
      buy(r, g.id, 0);
      expect([r.own.length, r.own.at(-1)]).toEqual([n, g.ware.what]);
      openStall(r, false, createRng(n));
    }
    r.pot = 0;
    expect([cannot(r, first(r, 'shell').id, 0), buy(r, first(r, 'shell').id, 0), r.own.length]).toEqual(['no_pouch', null, 3]);
    r.own = ['salt', 'salt'] satisfies Special[];
    expect(cannot(r, first(r, 'shell').id, 0)).toBe('no_points');
  });
  it('is not possible without points, a free hook, or room', () => {
    const poor = visit({ pot: 99 });
    expect(cannot(poor, first(poor, 'charm').id, 0)).toBe('no_points');
    const full = visit({ charms: ['kendang', 'gong', 'payon', 'korek', 'batik'], gift: true });
    for (const g of goods(full, 'charm')) expect(cannot(full, g.id, 0)).toBe('no_hook');
    const r = visit();
    expect([cannot(r, first(r, 'item').id, FULL - 1), cannot(r, first(r, 'item').id, FULL)]).toEqual([null, 'no_room']);
    r.bought.things = ['tea'];
    expect(cannot(r, first(r, 'item').id, FULL - 1)).toBe('no_room');
    for (const [run, kind] of [[poor, 'charm'], [full, 'charm']] as const) {
      const was = structuredClone(run);
      expect(buy(run, first(run, kind).id, 0)).toBeNull();
      expect(run).toEqual(was);
    }
  });
});

describe('one\u2019s own charms', () => {
  it('sell for half, and the others move together', () => {
    const r = visit({ pot: 0, charms: ['kendang', 'gong', 'payon'] });
    expect(sell(r, 1)).toBe(sellPrice(r, 'gong'));
    expect([r.pot, r.charms.map((c) => c.id)]).toEqual([PRICE.gong / 2, ['kendang', 'payon']]);
    expect(sell(r, 2)).toBeNull();
  });
  it('a black one can be moved, not sold', () => {
    const r = visit({ pot: 0, charms: ['kendang', 'lintah'] });
    expect([sellPrice(r, 'lintah'), sell(r, 1), r.pot, r.charms.length]).toEqual([null, null, 0, 2]);
    expect(move(r, 1, -1)).toBe(true);
    expect(r.charms.map((c) => c.id)).toEqual(['lintah', 'kendang']);
  });
  it('change places, but not over the end', () => {
    const r = visit({ charms: ['kendang', 'gong'] });
    expect([move(r, 0, -1), move(r, 1, 1), move(r, 5, 1)]).toEqual([false, false, false]);
    expect(move(r, 0, 1)).toBe(true);
    expect(r.charms.map((c) => c.id)).toEqual(['gong', 'kendang']);
  });
});

it('always adds up, whatever is done', () => {
  for (let seed = 0; seed < 2000; seed++) {
    const random = createRng(seed);
    const n = (most: number): number => Math.floor(random() * most);
    const r = visit({ seed, pot: n(3000), night: 1 + n(4), gift: random() < 0.5 });
    let pot = r.pot;
    for (let i = 0; i < 25; i++) {
      const g = r.stall!.goods[n(r.stall!.goods.length)]!;
      const act = n(4);
      const cost = freshPrice(r);
      if (act === 0) { if (buy(r, g.id, n(FULL + 1))) pot -= g.price; }
      else if (act === 1) { if (change(r, random)) pot -= cost; }
      else if (act === 2) pot += sell(r, n(5)) ?? 0;
      else move(r, n(5), random() < 0.5 ? 1 : -1);
      expect(r.pot).toBe(pot);
      expect(pot).toBeGreaterThanOrEqual(0);
      const ids = r.charms.map((c) => c.id);
      expect(ids.length).toBeLessThanOrEqual(5);
      expect(new Set(ids).size).toBe(ids.length);
      expect(r.own.length).toBeLessThanOrEqual(3);
      expect(new Set(r.stall!.goods.map((x) => x.id)).size).toBe(r.stall!.goods.length);
    }
    goOn(r, random);
    expect(r.stall).toBeNull();
  }
});
