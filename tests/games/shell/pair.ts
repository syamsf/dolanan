import { expect } from 'vitest';
import type { GameEvent } from '../../../src/core/game.ts';
import { createRng, type Rng } from '../../../src/core/rng.ts';
import { ShellMatch } from '../../../src/games/shell/match.ts';
import { byItself } from '../../../src/games/shell/moves.ts';
import { ITEMS, type ItemKind, type Look, type Round, type Seat } from '../../../src/games/shell/rules.ts';
import type { TableState } from '../../../src/shared/protocol.ts';
import { see } from './play.ts';

const NAMES = { 0: 'Ann', 2: 'Budi' };
const ALL22: readonly ItemKind[] = [...ITEMS, 'bell'];
const FOUR = { 0: 'Ann', 1: 'Budi', 2: 'Cici', 3: 'Dedi' };
export type Setup = { seed?: number; round?: Round; lamps?: number; load?: Look[][]; things?: ItemKind[][][]; seats?: Partial<Seat>[]; names?: Record<number, string>; keys?: number[]; /** In place of `things`: at each load, for each seat. */ deals?: (seats: readonly Seat[]) => ItemKind[][]; /** With the stall. */ special?: true };
/** Each one in turn, the last one for all that follow. */
const turns = <T>(all: readonly T[]): (() => T) => { let i = 0; return () => all[Math.min(i++, all.length - 1)]!; };
/** A match of Ann in slot 0 and Budi in slot 2, or some of it given. */
export const two = (o: Setup = {}): ShellMatch => sat([0, 2], { names: NAMES, ...o });
/** Of so many at one table, in the slots from 0 on: Ann, Budi, Cici, Dedi. */
export const table = (n: 2 | 3 | 4, o: Setup = {}): ShellMatch => sat([0, 1, 2, 3].slice(0, n), { names: FOUR, ...o });
function sat(slots: readonly number[], { seed = 1, names, keys, load, things, deals, special, ...own }: Setup): ShellMatch {
  const [l, t] = [load && turns(load), things && turns([...things, slots.map(() => [])])];
  return new ShellMatch({ mode: 'doubles', slots, length: 1, controllers: Object.fromEntries(slots.map((s) => [s, 'human' as const])), difficulty: 'normal', seed, ...(names ? { names } : {}), ...(keys ? { keys } : {}), ...(special ? { special } : {}) },
    { ...own, ...(l ? { load: () => [...l()] } : {}), ...(deals ? { things: deals } : t ? { things: () => t() } : {}) });
}
export const phoneOf = (m: ShellMatch, slot: number): TableState => m.view.phones!.get(slot)!;
export const does = (m: ShellMatch, slot: number, what: string): void => m.input(slot, { kind: 'choose', what });
/** Somebody at a phone, who knows only what it shows. */
export function hand(m: ShellMatch, slot: number, rng: Rng, fps = 120): (p?: TableState, frames?: number) => void {
  let [part, t, wait]: [string | null, number, number] = [null, 0, 0];
  return (p = phoneOf(m, slot), frames = 1) => {
    if (!p || p.do === 'watch') return;
    if (p.do === 'move') {
      const now = (see(m).move!).part;
      if (now !== part) [part, t] = [now, 0];
      return m.input(slot, { kind: 'reach', along: byItself(now, Math.max(0, (t += 1 / fps) - 0.5)) });
    }
    part = null;
    if ((wait += frames / fps) < 1) return;
    wait = 0;
    if (p.do === 'stall') { // now and then a thing, and then ready
      const g = p.stall!.goods.filter((x) => !x.sold && !x.no);
      if (p.stall!.ready) return;
      if (g.length === 0 || rng() < 0.4) return does(m, slot, 'leave');
      does(m, slot, `good:${g[Math.floor(rng() * g.length)]!.id}`);
      return does(m, slot, 'buy');
    }
    if (p.do === 'whom') return does(m, slot, rng() < 0.2 ? 'back' : `at:${p.aims[Math.floor(rng() * p.aims.length)]}`);
    if (p.do === 'kind') return does(m, slot, rng() < 0.5 ? 'live' : 'blank');
    if (p.do === 'thing') return does(m, slot, `gives:${p.others![Math.floor(rng() * p.others!.length)]!.id}`);
    if (p.do === 'take') return does(m, slot, `take:${p.others![Math.floor(rng() * p.others!.length)]!.id}`);
    const free = p.items.filter((x) => !x.no);
    if (free.length > 0 && rng() < 0.6) {
      does(m, slot, `item:${free[Math.floor(rng() * free.length)]!.id}`);
      return does(m, slot, 'use');
    }
    does(m, slot, `at:${p.aims[Math.floor(rng() * p.aims.length)]}`);
  };
}
export const both = (m: ShellMatch, seed: number, fps = 120): (() => void) => { const all = ([0, 2] as const).map((s) => hand(m, s, createRng(seed * 7 + s), fps)); return () => all.forEach((f) => f()); };
/** Of all 22 things some by chance at each load, as far as there is room. */
export const anyThings = (seed: number, n = 3) => { const rng = createRng(seed); return (seats: readonly Seat[]): ItemKind[][] => seats.map((s) => (s.lamps < 1 ? [] : Array.from({ length: Math.min(n, (seats.length > 2 ? 12 : 20) - s.items.length) }, () => ALL22[Math.floor(rng() * (seats.length > 2 ? 22 : 21))]!))); };
/** All of them. */
export const all = (m: ShellMatch, seed: number, fps = 120): (() => void) => { const each = see(m).seats.map(({ slot }) => [slot, hand(m, slot, createRng(seed * 7 + slot), fps)] as const); 
  // They look ten times a second, and all the time while a hand is busy: the whole picture takes longer to make than the match itself.
  let [n, busy] = [0, false];
  return () => {
    if (!busy && n++ % Math.round(fps / 10)) return;
    const { phones } = m.view;
    busy = [...phones!.values()].some((p) => p.do === 'move');
    for (const [slot, f] of each) f(phones!.get(slot), busy ? 1 : Math.round(fps / 10));
  };
};
/** To its end; everything that was told. */
export function played(m: ShellMatch, each: () => void, fps = 120, most = 3600): GameEvent[] {
  const all: GameEvent[] = [];
  for (let i = 0; i < most * fps && all.at(-1)?.type !== 'match'; i++) { each(); all.push(...m.step(1 / fps)); }
  expect(m.view.winner, 'it came to an end').not.toBeNull();
  return all;
}
