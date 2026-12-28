import { createRng, type Rng } from '../src/core/rng.ts';
import { decide, LEVELS, sightOf } from '../src/games/shell/dealer.ts';
import { MarketCourse } from '../src/games/shell/market.ts';
import { chance, learns, Memory, settled } from '../src/games/shell/mind.ts';
import { alive, deal, eject, left, loadGun, newTable, nextUp, shoot, startRound, take, use, type Table } from '../src/games/shell/rules.ts';
import type { Run } from '../src/games/shell/run.ts';
import { buy, openStall } from '../src/games/shell/stall.ts';
import { burst, doll, readsChalk, throwsBack } from '../src/games/shell/tricks.ts';

/**
 * Last Shell among friends with the stall, without time: is anything that is sold worth too much? Somebody who buys in one way plays equals who all buy things.
 *   node --experimental-transform-types scripts/shellMarket.ts [matches, 4000] [players, 2, 3 or 4; else all]
 */

/** `mine`: how many things lie before them. */
type Buys = (p: Run, mine: number) => void;
const things: Buys = (p, mine) => { for (const g of p.stall!.goods) if (g.ware.kind === 'item') buy(p, g.id, mine); };
const charm = (what: string, then: Buys): Buys => (p, mine) => {
  const g = p.stall!.goods.find((x) => x.ware.what === what);
  if (g && p.pot < g.price) return; // it is saved for
  if (g) buy(p, g.id, mine);
  then(p, mine);
};
const WAYS: Record<string, Buys> = { things, nothing: () => {}, basket: charm('keranjang', things), lighter: charm('korek', things), both: charm('korek', charm('keranjang', things)) };

/** One round; who won it and who went out, first to last, by seat. */
function round(t: Table, course: MarketCourse, first: number, rng: Rng): { by: number; gone: number[] } {
  const minds = new Map(t.seats.map(({ slot }) => [slot, new Memory(1, rng)]));
  const out = (fired: boolean): void => {
    const shell = eject(t, fired);
    for (const m of minds.values()) m.out(shell);
    readsChalk(t, shell, rng);
  };
  const gone: number[] = [];
  const look = (): void => {
    t.seats.forEach((s, i) => {
      if (alive(s) || s.max === 0 || gone.includes(i)) return;
      gone.push(i);
      Object.assign(s, { trap: null, doll: false });
      if (t.chalk?.by === s.slot) t.chalk = null;
    });
  };
  let up = t.seats[first]!.slot;
  let shots = 0;
  while (left(t).length > 1) {
    if (t.shells.length === 0) {
      deal(t, rng, course.more);
      loadGun(t, rng);
      for (const m of minds.values()) m.newLoad(t.told);
      shots = 0;
    }
    const mind = minds.get(up)!;
    const { act } = decide(sightOf(t, up, mind), LEVELS.normal, rng);
    if (act.do === 'shoot') {
      const live = chance(mind.mind);
      const [spent, used, lastLamp] = [t.spent.length, t.paid, t.seats[up]!.lamps === 1];
      const shot = shoot(t, up, act.at, rng);
      const self = act.at === up;
      if ((shot.kind === 'live') !== self) course.earns(up, { at: self ? 'self' : 'other', good: self ? 1 - live : live, spent, used, lastLamp, first: shots === 0, wins: shot.out, gold: false, echoed: false, dare: null });
      throwsBack(t, shot, up, act.at);
      shots++;
      out(true);
      look();
      if (!shot.again) up = nextUp(t, up);
      continue;
    }
    if (burst(t, up, act.id)) continue;
    const id = act.take === undefined ? act.id : take(t, up, act.id, act.take, mind.ids)!.id;
    const used = use(t, up, id, mind.ids, rng, act.answer, settled(t.shells, minds.values()));
    if (!used) throw new Error('that cannot be used');
    learns(used, up, minds);
    if (used.kind === 'tea') out(false);
    look();
    if (!alive(t.seats[up]!)) {
      up = nextUp(t, up);
      continue;
    }
    const too = doll(t, used, up, rng, (slot) => minds.get(slot)!.ids);
    if (too) learns(too.did, too.owner, minds);
  }
  return { by: t.seats.findIndex(alive), gone };
}

/** Who wins a match in which the first one buys `way`, and everyone else things. */
function match(n: number, way: Buys, seed: number): boolean {
  const rng = createRng(seed);
  const slots = Array.from({ length: n }, (_, i) => i);
  const odd = seed % n; // in every seat as often
  const t = newTable(slots);
  const course = new MarketCourse(rng, slots.map(String), t.full);
  for (;;) {
    const { rules, more, first, seats } = course.begin();
    startRound(t, rules, more, first, seats);
    const { by, gone } = round(t, course, first!, rng);
    course.out(gone);
    if (course.next(by) === 'over') return course.champion === odd;
    course.purses.forEach((p, i) => {
      openStall(p, false, rng);
      (i === odd ? way : things)(p, t.seats[i]!.items.length);
      p.stall = null;
    });
  }
}

const [matches, only] = [Number(process.argv[2] ?? 4000), process.argv[3] ? Number(process.argv[3]) : null];
for (const n of [2, 3, 4]) {
  if (only !== null && only !== n) continue;
  for (const [name, way] of Object.entries(WAYS)) {
    let won = 0;
    for (let seed = 0; seed < matches; seed++) if (match(n, way, seed)) won++;
    console.log(`${n} players, one buys ${name.padEnd(8)} wins ${(100 * won / matches).toFixed(1)} of 100, an equal share is ${(100 / n).toFixed(1)}`);
  }
}
