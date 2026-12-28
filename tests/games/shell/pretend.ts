import { createRng, type Rng } from '../../../src/core/rng.ts';
import { decide, sightOf, type Way } from '../../../src/games/shell/dealer.ts';
import { chance, learns, Memory, settled } from '../../../src/games/shell/mind.ts';
import { alive, beginner, COUNTS, deal, eject, loadGun, newTable, nextUp, NORMAL, shoot, steal, take, use, type ItemKind, type Table, type Used } from '../../../src/games/shell/rules.ts';
import type { GoodShot } from '../../../src/games/shell/score.ts';
import { burst, copies, readsChalk, throwsBack } from '../../../src/games/shell/tricks.ts';

/** Someone who remembers everything and uses the clear things. */
export const CLEVER: Way = { keeps: 1, honest: 1, care: 1, uses: 'clear' };
/** What the design calls clear ("The dealer"): its pretend player leaves the rest lying. */
export const LIST: readonly ItemKind[] = ['matches', 'magnifier', 'cuffs', 'coin', 'saw'];

/** What a run wants to know of a round. `more`: things at each load, by seat; `good`: the first seat's shots that went well; `bad`: one that did not, or a lamp it lost; `tipped`: a live shell it tipped out. */
export interface Watch { more: readonly number[]; good(s: Omit<GoodShot, 'streak'>): void; bad(): void; tipped(s: Omit<GoodShot, 'streak'>): void; used?(by: number, u: Used): void }

/** One round without time; who won it. */
export function playRound(t: Table, ways: readonly [Way, Way], rng: Rng, only: readonly ItemKind[], watch?: Watch): number {
  const minds = new Map(t.seats.map(({ slot }, i) => [slot, new Memory(ways[i]!.keeps, rng)]));
  const out = (fired: boolean): void => {
    const shell = eject(t, fired);
    for (const m of minds.values()) m.out(shell);
    readsChalk(t, shell, rng);
  };
  let up = beginner(t);
  let shots = 0;
  while (t.seats.every(alive)) {
    if (t.shells.length === 0) {
      deal(t, rng, watch?.more);
      if (t.rules.mask === 'fingers') steal(t, rng);
      loadGun(t, rng);
      for (const m of minds.values()) {
        m.newLoad(t.rules.mask === 'fog' ? { all: t.told.live + t.told.blank } : t.told);
        if (t.own) m.adds(COUNTS[t.own]);
      }
      up = beginner(t);
      shots = 0;
    }
    const mine = minds.get(up)!;
    const all = sightOf(t, up, mine);
    const sight = up === 0 ? { ...all, can: all.can.filter((x) => only.includes(x.kind)) } : all;
    const { act } = decide(sight, ways[t.seats.findIndex((s) => s.slot === up)]!, rng);
    if (act.do === 'shoot') {
      const live = chance(mine.mind);
      const shot = shoot(t, up, act.at, rng);
      const { again, kind, lost, out: wins } = shot;
      if (watch && up === 0) {
        const at = act.at === 0 ? 'self' : 'other';
        if ((kind === 'live') === (at === 'other')) watch.good({ at, good: at === 'other' ? live : 1 - live, spent: t.spent.length, used: t.paid, lastLamp: t.seats[0]!.lamps === 1, first: shots === 0, wins });
        else watch.bad();
      } else if (act.at === 0 && lost > 0) watch?.bad();
      if (throwsBack(t, shot, up, act.at)?.lost && up === 0) watch?.bad();
      shots++;
      out(true);
      if (!again) up = nextUp(t, up);
      continue;
    }
    if (burst(t, up, act.id)) continue;
    const id = act.take === undefined ? act.id : take(t, up, act.id, act.take, mine.ids)!.id;
    const used = use(t, up, id, mine.ids, rng, act.answer, settled(t.shells, minds.values()));
    if (!used) throw new Error('that cannot be used');
    watch?.used?.(up, used);
    learns(used, up, minds);
    if (used.kind === 'tea') {
      if (watch && up === 0 && t.shells[0]!.kind === 'live') watch.tipped({ at: 'other', good: chance(mine.mind), spent: t.spent.length, used: t.paid, lastLamp: t.seats[0]!.lamps === 1, first: shots === 0, wins: false });
      out(false);
    }
    if (used.kind === 'remedy' && up === 0 && used.lamps < 0) watch?.bad();
    const foe = t.seats.find((s) => s.slot !== up)!.slot;
    const too = copies(t, used, up, rng, minds.get(foe)!.ids);
    if (too) learns(too, foe, minds);
  }
  return t.seats.find(alive)!.slot;
}

/** Of `n` last rounds, the share the player wins: it decides the match. */
export function share(way: Way, n: number, only: readonly ItemKind[] = LIST): number {
  let won = 0;
  for (let seed = 0; seed < n; seed++) {
    const t = newTable([0, 2], NORMAL[3]);
    if (playRound(t, [CLEVER, way], createRng(seed), only) === 0) won++;
  }
  return won / n;
}
