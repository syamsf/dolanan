import { expect } from 'vitest';
import type { GameEvent } from '../../../src/core/game.ts';
import { createRng, type Rng } from '../../../src/core/rng.ts';
import { ShellMatch } from '../../../src/games/shell/match.ts';
import { byItself } from '../../../src/games/shell/moves.ts';
import type { ItemKind, Look, Round, Seat } from '../../../src/games/shell/rules.ts';
import type { TableState } from '../../../src/shared/protocol.ts';
import { see } from './play.ts';

const NAMES = { 0: 'Ann', 2: 'Budi' };
export type Setup = { seed?: number; round?: Round; lamps?: number; load?: Look[][]; things?: [ItemKind[], ItemKind[]][]; seats?: Partial<Seat>[]; names?: Record<number, string>; keys?: number[] };
/** Each one in turn, the last one for all that follow. */
const turns = <T>(all: readonly T[]): (() => T) => { let i = 0; return () => all[Math.min(i++, all.length - 1)]!; };
/** A match of Ann in slot 0 and Budi in slot 2, or some of it given. */
export function two({ seed = 1, names = NAMES, keys, load, things, ...own }: Setup = {}): ShellMatch {
  const [l, t] = [load && turns(load), things && turns([...things, [[], []] as [ItemKind[], ItemKind[]]])];
  return new ShellMatch({ mode: 'singles', length: 1, controllers: { 0: 'human', 2: 'human' }, difficulty: 'normal', seed, names, ...(keys ? { keys } : {}) },
    { ...own, ...(l ? { load: () => [...l()] } : {}), ...(t ? { things: () => t() } : {}) });
}
export const phoneOf = (m: ShellMatch, slot: number): TableState => m.view.phones!.get(slot)!;
export const does = (m: ShellMatch, slot: number, what: string): void => m.input(slot, { kind: 'choose', what });
/** Somebody at a phone, who knows only what it shows. */
function hand(m: ShellMatch, slot: 0 | 2, rng: Rng, fps = 120): () => void {
  let [part, t, wait]: [string | null, number, number] = [null, 0, 0];
  return () => {
    const p = phoneOf(m, slot);
    if (!p || p.do === 'watch') return;
    if (p.do === 'move') {
      const now = (see(m).move!).part;
      if (now !== part) [part, t] = [now, 0];
      return m.input(slot, { kind: 'reach', along: byItself(now, Math.max(0, (t += 1 / fps) - 0.5)) });
    }
    part = null;
    if ((wait += 1 / fps) < 1) return;
    wait = 0;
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
/** To its end; everything that was told. */
export function played(m: ShellMatch, each: () => void, fps = 120, most = 3600): GameEvent[] {
  const all: GameEvent[] = [];
  for (let i = 0; i < most * fps && m.view.winner === null; i++) { each(); all.push(...m.step(1 / fps)); }
  expect(m.view.winner, 'it came to an end').not.toBeNull();
  return all;
}
