import { createRng, type Rng } from '../../../src/core/rng.ts';
import type { CharmId } from '../../../src/games/shell/charms.ts';
import { wayOf, type Level } from '../../../src/games/shell/dealer.ts';
import { ITEMS, newTable, startRound, type ItemKind, type Special, type Used } from '../../../src/games/shell/rules.ts';
import { accept, endRound, goOn, has, missed, newRun, nextOwn, nextRound, roundCount, scored, tempts, usedBy, wentWell, type Run } from '../../../src/games/shell/run.ts';
import { buy, cannot, change, freshPrice, openStall, type Good } from '../../../src/games/shell/stall.ts';
import { CLEVER, playRound } from './pretend.ts';

/** How someone spends: on charms and a lamp before a boss, but never more than half; whatever they can; or never. */
export type Buys = 'sensible' | 'all' | 'none';

function shop(r: Run, buys: Buys, mine: number, rng: Rng): void {
  if (buys === 'none') {
    for (const g of [...r.stall!.goods]) if (g.price === 0) buy(r, g.id, mine);
    return;
  }
  const least = buys === 'all' ? 0 : r.pot / 2;
  const may = (g: Good): boolean => !g.sold && cannot(r, g.id, mine) === null && r.pot - g.price >= least;
  const wanted = (g: Good): boolean => buys === 'all' || g.ware.kind === 'charm' || (g.ware.kind === 'lamp' && r.round === 3);
  for (;;) {
    const goods = r.stall!.goods.filter((g) => may(g) && wanted(g));
    const g = goods.find((x) => x.ware.kind === 'lamp' && r.round === 3) ?? goods[Math.floor(rng() * goods.length)];
    if (g) buy(r, g.id, mine);
    else if (buys !== 'all' || r.pot < freshPrice(r) || !change(r, rng)) return;
  }
}

/** Of dares: the shot at oneself when that is what they would do anyway, all, or none. Without things is never wise for who uses them well. */
export type Takes = 'wise' | 'all' | 'none';
/** At even odds nobody sensible fires at themselves: what is live might be gold, and take two. */
const RISKS = 0.49;

export interface Played {
  /** Nights won. */
  won: number;
  /** What there was to take home after each of them. */
  pots: number[];
  /** What hung there when each of them was won. */
  charms: CharmId[][];
  /** The shells of their own then. */
  own: Special[][];
}
/** Whoever is sensible takes no black charm, unless they mean to go home early. `own`, `charms`: with these from the start; `self`: how readily they fire at themselves. */
export interface How { kinds?: readonly ItemKind[]; only?: readonly ItemKind[]; used?: (by: number, u: Used) => void; dares?: Takes; black?: 'all' | 'none' | CharmId; own?: readonly Special[]; self?: number; charms?: readonly CharmId[] }
/** A run until it is lost, or for `most` nights, by someone who counts and uses all they have well. */
export function playRun(level: Level, buys: Buys, seed: number, most = 3, of: typeof wayOf = wayOf, o: How = {}): Played {
  const [rng, luck] = [createRng(seed), createRng(seed ^ 0x51ed27)];
  const r = newRun(luck);
  const t = newTable([0, 2]);
  const got: Played = { won: 0, pots: [], charms: [], own: [] };
  const [dares, black] = [o.dares ?? 'wise', o.black ?? 'none'];
  if (o.own) r.own = [...o.own];
  if (o.charms) r.charms = o.charms.map((id) => ({ id, grown: 0 }));
  while (got.won < most) {
    const { rules, more } = nextRound(r, luck);
    startRound(t, o.kinds ? { ...rules, kinds: o.kinds } : rules, more);
    const { more: his, ...way } = of(level, r.night);
    const winner = playRound(t, [CLEVER, way], rng, o.only ?? ITEMS, {
      used: (by, u) => {
        if (by === 0) usedBy(r, u.kind);
        o.used?.(by, u);
      },
      risks: o.self ?? RISKS, first: more.first, leech: has(r, 'lintah'), own: () => nextOwn(r, rng),
      takes: (d, live) => dares === 'all' || (dares === 'wise' && d === 'self' && live <= RISKS),
      more: [has(r, 'keranjang') ? 1 : 0, his],
      good: (s) => scored(r, wentWell(r, s)),
      bad: () => missed(r),
      tipped: (s) => { if (has(r, 'sisa')) scored(r, wentWell(r, s)); },
    });
    if (winner !== 0) return got;
    const mine = t.seats[0]!;
    const night = endRound(r, roundCount(r, mine.lamps), { left: mine.items.length, saved: more.umbrella && !mine.umbrella });
    if (night) {
      got.won++;
      got.pots.push(r.pot);
      got.charms.push(r.charms.map((c) => c.id));
      got.own.push([...r.own]);
      goOn(r, luck);
    } else if (black !== 'none') {
      const dark = tempts(r, luck);
      if (dark && (black === 'all' || black === dark)) accept(r, dark);
    }
    openStall(r, night, luck);
    shop(r, buys, mine.items.length, luck);
  }
  return got;
}
