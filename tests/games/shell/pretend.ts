import { createRng, type Rng } from '../../../src/core/rng.ts';
import { decide, sightOf, type Way } from '../../../src/games/shell/dealer.ts';
import { Memory } from '../../../src/games/shell/mind.ts';
import { alive, deal, eject, loadGun, newTable, nextUp, NORMAL, shoot, take, use, type ItemKind, type Table } from '../../../src/games/shell/rules.ts';

/** Someone who remembers everything and uses the clear things. */
export const CLEVER: Way = { keeps: 1, honest: 1, care: 1, uses: 'clear' };
/** What the design calls clear ("The dealer"): its pretend player leaves the rest lying. */
export const LIST: readonly ItemKind[] = ['matches', 'magnifier', 'cuffs', 'coin', 'saw'];

/** One round without time; who won it. */
export function playRound(t: Table, ways: readonly [Way, Way], rng: Rng, only: readonly ItemKind[]): number {
  const minds = new Map(t.seats.map(({ slot }, i) => [slot, new Memory(ways[i]!.keeps, rng)]));
  const out = (fired: boolean): void => {
    const shell = eject(t, fired);
    for (const m of minds.values()) m.out(shell);
  };
  let up = t.seats[0]!.slot;
  while (t.seats.every(alive)) {
    if (t.shells.length === 0) {
      deal(t, rng);
      loadGun(t, rng);
      for (const m of minds.values()) m.newLoad(t.told);
      up = t.seats[0]!.slot;
    }
    const mine = minds.get(up)!;
    const all = sightOf(t, up, mine);
    const sight = up === 0 ? { ...all, can: all.can.filter((x) => only.includes(x.kind)) } : all;
    const { act } = decide(sight, ways[t.seats.findIndex((s) => s.slot === up)]!, rng);
    if (act.do === 'shoot') {
      const { again } = shoot(t, up, act.at);
      out(true);
      if (!again) up = nextUp(t, up);
      continue;
    }
    const id = act.take === undefined ? act.id : take(t, up, act.id, act.take, mine.ids)!.id;
    const used = use(t, up, id, mine.ids, rng);
    if (!used) throw new Error('that cannot be used');
    if (used.kind === 'magnifier') mine.sees(1, used.shell);
    if (used.kind === 'card') mine.sees(used.place, used.shell);
    if (used.kind === 'coin') for (const m of minds.values()) m.turns();
    if (used.kind === 'tea') out(false);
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
