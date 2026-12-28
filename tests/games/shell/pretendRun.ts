import { createRng, type Rng } from '../../../src/core/rng.ts';
import type { CharmId } from '../../../src/games/shell/charms.ts';
import { wayOf, type Level } from '../../../src/games/shell/dealer.ts';
import { ITEMS, newTable, startRound, type ItemKind, type Used } from '../../../src/games/shell/rules.ts';
import { endRound, goOn, has, missed, newRun, nextRound, roundCount, scored, wentWell, type Run } from '../../../src/games/shell/run.ts';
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

export interface Played {
  /** Nights won. */
  won: number;
  /** What there was to take home after each of them. */
  pots: number[];
  /** What hung there when each of them was won. */
  charms: CharmId[][];
}
/** A run until it is lost, or for `most` nights, by someone who counts and uses all they have well. */
export function playRun(level: Level, buys: Buys, seed: number, most = 3, of: typeof wayOf = wayOf, o: { kinds?: readonly ItemKind[]; only?: readonly ItemKind[]; used?: (by: number, u: Used) => void } = {}): Played {
  const [rng, luck] = [createRng(seed), createRng(seed ^ 0x51ed27)];
  const r = newRun(luck);
  const t = newTable([0, 2]);
  const got: Played = { won: 0, pots: [], charms: [] };
  while (got.won < most) {
    const { rules, more } = nextRound(r, luck);
    startRound(t, o.kinds ? { ...rules, kinds: o.kinds } : rules, more);
    const { more: his, ...way } = of(level, r.night);
    const winner = playRound(t, [CLEVER, way], rng, o.only ?? ITEMS, {
      ...(o.used ? { used: o.used } : {}),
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
      goOn(r, luck);
    }
    openStall(r, night, luck);
    shop(r, buys, mine.items.length, luck);
  }
  return got;
}
