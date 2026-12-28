import type { Rng } from '../../core/rng.ts';
import { CHARMS, HOOKS, isBlack, type CharmId, type Sold } from './charms.ts';
import { FULL, ITEMS, shuffle, type ItemKind, type Special } from './rules.ts';
import type { Run } from './run.ts';

export type Ware = { kind: 'charm'; what: Sold } | { kind: 'shell'; what: Special } | { kind: 'item'; what: ItemKind } | { kind: 'lamp'; what: 'lamp' };
/** `price` 0: a gift. */
export interface Good { id: number; ware: Ware; price: number; sold: boolean }
/** `changed`: how often other things were asked for at this visit. */
export interface Stall { goods: Good[]; changed: number }

/** In the first night. A shell of one's own is of use to both sides, so it is cheap. Fitted so that no charm hangs in more than twice as many of the best runs as the middle one (tests/games/shell/runs.test.ts). */
export const PRICE: Record<Sold | Special | 'item' | 'lamp' | 'fresh', number> = {
  kelereng: 150, kerupuk: 250, korek: 200, sisa: 200, kendang: 250, kentongan: 250, payon: 250,
  gong: 300, kunang: 300, celengan: 300, batik: 300, payung: 350, keranjang: 350, cermin: 350, angklung: 400,
  salt: 100, honey: 150, echo: 50, item: 100, lamp: 300, fresh: 50,
};
const DEARER = 1.5;
const CHARMS_THERE = 3;
/** A friend is shown so many things, and the charms that change the table; those that only make points are of no use there. */
const FOUR = 4;
export const TABLE = ['keranjang', 'korek'] as const satisfies readonly Sold[];
const SHELLS: readonly Special[] = ['salt', 'honey', 'echo'];
/** So many shells of their own somebody has at most. */
export const POUCH = 3;

const dear = (price: number, night: number): number => Math.round((price * DEARER ** (night - 1)) / 10) * 10;
export const priceOf = (w: Ware, night: number): number => dear(PRICE[w.kind === 'charm' || w.kind === 'shell' ? w.what : w.kind], night);
/** Each time dearer than the last. */
export const freshPrice = (r: Run): number => dear(PRICE.fresh, r.night) * ((r.stall?.changed ?? 0) + 1);
/** Null: nobody buys a black one. */
export const sellPrice = (r: Run, id: CharmId): number | null => (isBlack(id) ? null : Math.round(dear(PRICE[id], r.night) / 2));

/** What was not there a moment ago comes first. */
function stock(r: Run, rng: Rng, was: readonly Good[], gift: boolean): Good[] {
  const make = (ware: Ware, price = priceOf(ware, r.night)): Good => ({ id: ++r.made, ware, price, sold: false });
  const there = new Set<string>(was.map((g) => g.ware.what));
  const newFirst = <T extends string>(all: readonly T[]): T[] => shuffle(all, rng).sort((a, b) => Number(there.has(a)) - Number(there.has(b)));
  if (r.market) return [
    ...newFirst(r.market.kinds).slice(0, FOUR).map((what) => make({ kind: 'item', what })),
    ...TABLE.filter((id) => !r.charms.some((c) => c.id === id)).map((what) => make({ kind: 'charm', what })),
  ];
  const kept = was.filter((g) => g.price === 0 && !g.sold);
  const free = CHARMS.filter((id) => !r.charms.some((c) => c.id === id) && !kept.some((g) => g.ware.what === id));
  const charms = newFirst(free).slice(0, CHARMS_THERE - kept.length).map((what, i) => make({ kind: 'charm', what }, gift && i === 0 ? 0 : undefined));
  return [...kept, ...charms, make({ kind: 'item', what: newFirst(ITEMS)[0]! }), make({ kind: 'shell', what: newFirst(SHELLS)[0]! }), was.find((g) => g.ware.kind === 'lamp') ?? make({ kind: 'lamp', what: 'lamp' })];
}

/** `gift`: one charm is there for nothing. */
export function openStall(r: Run, gift: boolean, rng: Rng): Stall {
  r.stall = { goods: stock(r, rng, [], gift), changed: 0 };
  return r.stall;
}

export type NotSold = 'no_points' | 'no_hook' | 'no_room' | 'no_pouch';
/** Why it cannot be bought now. `mine`: how many things lie before the player. */
export function cannot(r: Run, id: number, mine: number): NotSold | null {
  const g = r.stall?.goods.find((x) => x.id === id);
  if (!g) return null;
  if (g.ware.kind === 'charm' && r.charms.length >= HOOKS) return 'no_hook';
  if (g.ware.kind === 'item' && mine + r.bought.things.length >= (r.market?.room ?? FULL)) return 'no_room';
  if (g.ware.kind === 'shell' && r.own.length >= POUCH) return 'no_pouch';
  return r.pot < g.price ? 'no_points' : null;
}

/** Null, and nothing done, if it may not be. */
export function buy(r: Run, id: number, mine: number): Good | null {
  const g = r.stall?.goods.find((x) => x.id === id);
  if (!g || g.sold || cannot(r, id, mine)) return null;
  g.sold = true;
  r.pot -= g.price;
  if (g.ware.kind === 'charm') r.charms.push({ id: g.ware.what, grown: 0 });
  else if (g.ware.kind === 'item') r.bought.things.push(g.ware.what);
  else if (g.ware.kind === 'shell') r.own.push(g.ware.what);
  else r.bought.lamp = true;
  return g;
}

/** Other things on the hooks and the counter. */
export function change(r: Run, rng: Rng): boolean {
  const cost = freshPrice(r);
  if (!r.stall || r.pot < cost) return false;
  r.pot -= cost;
  r.stall = { goods: stock(r, rng, r.stall.goods, false), changed: r.stall.changed + 1 };
  return true;
}

/** Of one's own charms the one at this place, from 0. Returns what it brought; null if it cannot be sold. */
export function sell(r: Run, no: number): number | null {
  const c = r.charms[no];
  if (!c) return null;
  const price = sellPrice(r, c.id);
  if (price === null) return null;
  r.charms.splice(no, 1);
  r.pot += price;
  return price;
}
export function move(r: Run, no: number, way: -1 | 1): boolean {
  const [a, b] = [r.charms[no], r.charms[no + way]];
  if (!a || !b) return false;
  [r.charms[no], r.charms[no + way]] = [b, a];
  return true;
}
