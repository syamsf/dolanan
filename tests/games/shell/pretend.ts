import { createRng, type Rng } from '../../../src/core/rng.ts';
import { decide, sightOf, type Way } from '../../../src/games/shell/dealer.ts';
import { breaks, kept, offers, type Dare } from '../../../src/games/shell/dares.ts';
import { chance, learns, Memory, settled } from '../../../src/games/shell/mind.ts';
import { alive, beginner, COUNTS, deal, eject, loadGun, newTable, nextUp, NORMAL, shoot, steal, take, use, type ItemKind, type Special, type Table, type Used } from '../../../src/games/shell/rules.ts';
import type { GoodShot } from '../../../src/games/shell/score.ts';
import { burst, copies, leeches, readsChalk, throwsBack } from '../../../src/games/shell/tricks.ts';

/** Someone who remembers everything and uses the clear things. */
export const CLEVER: Way = { keeps: 1, honest: 1, care: 1, uses: 'clear' };
/** What the design calls clear ("The dealer"): its pretend player leaves the rest lying. */
export const LIST: readonly ItemKind[] = ['matches', 'magnifier', 'cuffs', 'coin', 'saw'];

/** What a run wants to know of a round. `more`: things at each load, by seat; `good`: the first seat's shots that went well; `bad`: one that did not, or a lamp it lost; `tipped`: a live shell it tipped out. `first`: things more at the first load; `own`: the shell of its own for the next one; `leech`: it hangs there; `risks`: it fires at itself only when it is no likelier than this to be live; `takes`: whether it takes a dare, by the chance that the next shell is live. */
export interface Watch { more: readonly number[]; good(s: Omit<GoodShot, 'streak'>): void; bad(): void; tipped(s: Omit<GoodShot, 'streak'>): void; used?(by: number, u: Used): void; first?: number; own?(): Special | null; leech?: boolean; risks?: number; takes?(d: Dare, live: number): boolean }

/** After an echo a hit costs two lamps: at oneself only when it is this unlikely to be live. */
const AFTER_ECHO = 0.2;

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
  let [dare, asked]: [Dare | null, boolean] = [null, false];
  while (t.seats.every(alive)) {
    if (t.shells.length === 0) {
      deal(t, rng, watch && [watch.more[0]! + (t.loads === 0 ? watch.first ?? 0 : 0), watch.more[1]!]);
      if (t.rules.masks[0] === 'fingers') steal(t, rng);
      t.own = watch?.own?.() ?? null;
      loadGun(t, rng);
      for (const m of minds.values()) {
        m.newLoad(t.rules.masks[0] === 'fog' ? { all: t.told.live + t.told.blank } : t.told);
        if (t.own) m.owns(COUNTS[t.own]);
      }
      up = beginner(t);
      shots = 0;
      [dare, asked] = [null, false];
    }
    const mine = minds.get(up)!;
    if (watch?.takes && up === 0 && !asked) {
      asked = true;
      const d = offers({ load: t.loads, things: t.seats[0]!.items.length }, rng);
      if (d && watch.takes(d, chance(mine.mind))) dare = d;
    }
    const all = sightOf(t, up, mine);
    const sight = up === 0 ? { ...all, can: dare === 'bare' ? [] : all.can.filter((x) => only.includes(x.kind)) } : all;
    const { act: first } = decide(sight, ways[t.seats.findIndex((s) => s.slot === up)]!, rng);
    const act = watch?.risks !== undefined && up === 0 && first.do === 'shoot' && first.at === 0 && !(dare === 'self' && shots === 0) && chance(mine.mind) > (t.echo ? AFTER_ECHO : watch.risks) ? { ...first, at: 2 } : first;
    if (dare && up === 0 && breaks(dare, act.do === 'shoot' ? { do: 'shoot', self: act.at === 0 } : { do: 'use' })) {
      steal(t, rng);
      dare = null;
    }
    if (act.do === 'shoot') {
      const live = chance(mine.mind);
      const shot = shoot(t, up, act.at, rng);
      const { again, kind, lost, out: wins } = shot;
      if (watch && up === 0) {
        const at = act.at === 0 ? 'self' : 'other';
        if ((kind === 'live') === (at === 'other')) watch.good({ at, good: at === 'other' ? live : 1 - live, spent: t.spent.length, used: t.paid, lastLamp: t.seats[0]!.lamps === 1, first: shots === 0, wins, gold: shot.sort === 'gold', dare });
        else watch.bad();
      } else if (act.at === 0 && lost > 0) watch?.bad();
      if (up === 0 && watch?.leech) leeches(t, shot, up, act.at);
      if (dare && up === 0) dare = kept(dare, 'shot');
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
      if (watch && up === 0 && t.shells[0]!.kind === 'live') watch.tipped({ at: 'other', good: chance(mine.mind), spent: t.spent.length, used: t.paid, lastLamp: t.seats[0]!.lamps === 1, first: shots === 0, wins: false, gold: false, dare });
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
