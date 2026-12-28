import { expect } from 'vitest';
import type { Difficulty, GameConfig, GameEvent, TableInput } from '../../../src/core/game.ts';
import { ShellMatch, type PhaseName, type ShellView } from '../../../src/games/shell/match.ts';
import { createRng } from '../../../src/core/rng.ts';
import { byItself } from '../../../src/games/shell/moves.ts';
import type { Dare } from '../../../src/games/shell/dares.ts';
import { countsAs, shuffle, type ItemKind, type Look, type Round, type Seat, type ShellKind } from '../../../src/games/shell/rules.ts';
import type { Charm, CharmId } from '../../../src/games/shell/charms.ts';
import type { Run } from '../../../src/games/shell/run.ts';
import type { TableState } from '../../../src/shared/protocol.ts';

/** Those of the first stage. */
export const THREE: readonly Charm[] = (['kendang', 'kentongan', 'kelereng'] as const).map((id) => ({ id, grown: 0 }));
type Who = 'human' | 'ai';
/** Each one in turn, the last one for all that follow. */
const turns = <T>(all: readonly T[]): (() => T) => { let i = 0; return () => all[Math.min(i++, all.length - 1)]!; };
const config = (o: { a?: Who; seed?: number; level?: Difficulty; special?: boolean; challenge?: boolean }): GameConfig =>
  ({ mode: 'singles', length: 1, controllers: { 0: o.a ?? 'human', 2: 'ai' }, difficulty: o.level ?? 'normal', seed: o.seed ?? 1, ...(o.special ? { special: true } : {}), ...(o.challenge ? { challenge: true as const } : {}) });
/** For looking at one turn: three lamps each, five shells, a saw for the player at each load, nothing for Dalang, and charms that count each shot. `load`: each load in turn, the last one for all that follow. */
export function make(o: { a?: Who; seed?: number; load?: ShellKind[][] } = {}): ShellMatch {
  const five = createRng((o.seed ?? 1) + 77);
  const load = o.load ? turns(o.load) : () => shuffle<ShellKind>(['live', 'blank', 'live', 'blank', five() < 0.5 ? 'live' : 'blank'], five);
  return new ShellMatch(config(o), { load: () => [...load()], things: ([me]) => [me!.items.length > 0 ? [] : ['saw'], []], charms: THREE, round: 2, lamps: 3 });
}
/** A match as it is played, or with some of it given: each load in turn, and what both are dealt with it. `dares`, `tempt`: at each load, and after each round; none where the loads are given, unless they are too. `story`: none, unless it is asked for. */
export function whole(o: { a?: Who; seed?: number; level?: Difficulty; special?: boolean; round?: Round; lamps?: number; load?: Look[][]; things?: [ItemKind[], ItemKind[]][]; dares?: (Dare | null)[]; tempt?: CharmId | null; story?: 'all' | 'heard' | 'none'; challenge?: boolean; run?: Partial<Run>; seats?: Partial<Seat>[] } = {}): ShellMatch {
  const [load, things] = [o.load && turns(o.load), o.things && turns([...o.things, [[], []] as [ItemKind[], ItemKind[]]])];
  const dares = o.dares ? turns(o.dares) : o.load ? () => null : undefined;
  const tempt = o.tempt !== undefined || o.load ? () => o.tempt ?? null : undefined;
  return new ShellMatch(config(o), {
    story: o.story ?? 'none', ...(dares ? { dares } : {}), ...(tempt ? { tempt } : {}),
    ...(load ? { load: () => [...load()] } : {}), ...(things ? { things: () => things() } : {}),
    ...(o.round ? { round: o.round } : {}), ...(o.lamps ? { lamps: o.lamps } : {}), ...(o.run ? { run: o.run } : {}), ...(o.seats ? { seats: o.seats } : {}),
  });
}
/** A run, or some of it. */
export const night = (o: Omit<Parameters<typeof whole>[0] & object, 'challenge'> = {}): ShellMatch => whole({ ...o, challenge: true });
/** Somebody plays slot 0 by the phone: uses what may be used, thinks for `think` s before each act, and shoots by the count. To be called before each step of 1/`fps` s with what the last one told. */
export function player(m: ShellMatch, think = 3, fps = 120): (heard: readonly GameEvent[]) => void {
  let [gone, load, wait, t] = [{ live: 0, blank: 0 }, 0, 0, 0];
  let part: string | null = null;
  return (heard) => {
    const v = see(m);
    if (v.load !== load) [load, gone] = [v.load, { live: 0, blank: 0 }];
    for (const e of fx(heard, 'open')) gone[e.kind as ShellKind]++;
    if (v.move?.by === 0) {
      if (part !== v.move.part) [part, t] = [v.move.part, 0];
      m.input(0, { kind: 'reach', along: byItself(v.move.part, Math.max(0, (t += 1 / fps) - 0.6)) });
      return;
    }
    part = null;
    const p = phone(m);
    if (p.do === 'watch') { wait = 0; return; }
    if ((wait += 1 / fps) < think) return;
    wait = 0;
    if (p.do === 'ask') return choose(m, 'on');
    if (p.do === 'dare' || p.do === 'bargain') return choose(m, v.load % 2 ? 'yes' : 'no');
    if (p.do === 'stall') { // one thing that can be had, and on
      const g = p.stall!.goods.find((x) => !x.sold && !x.no);
      if (!g || p.stall!.goods.some((x) => x.sold)) return choose(m, 'leave');
      choose(m, `good:${g.id}`);
      return choose(m, 'buy');
    }
    if (p.do === 'take') return choose(m, `take:${p.others![0]!.id}`);
    if (p.do === 'kind') return choose(m, 'live');
    if (p.do === 'thing') return choose(m, `gives:${p.others![0]!.id}`);
    const dull = new Set(['card', ...(p.lamps[0]![0] === p.lamps[0]![1] ? ['matches', 'remedy'] : []), ...(p.known ? ['magnifier', 'tea'] : ['coin'])]);
    const thing = p.dare?.which === 'bare' ? undefined : p.items.find((x) => !x.no && !dull.has(x.kind));
    if (thing) {
      choose(m, `item:${thing.id}`);
      return choose(m, 'use');
    }
    const look = p.known?.find((x) => x.place === 1)?.kind as Look | undefined;
    const seen = look && countsAs(look);
    const told = 'all' in v.told ? { live: v.told.all / 2, blank: v.told.all / 2 } : v.told;
    const live = told.live - gone.live;
    choose(m, seen === 'live' || (!seen && live / (live + told.blank - gone.blank) >= 0.5) ? 'at:2' : 'at:0');
  };
}

export const see = (m: ShellMatch): ShellView => m.view.scene as ShellView;
export const phone = (m: ShellMatch): TableState => m.view.phones!.get(0)!;
export const run = (m: ShellMatch, sec: number, fps = 120): GameEvent[] => Array.from({ length: Math.round(sec * fps) }, () => m.step(1 / fps)).flat();
/** Goes on until `of`, looking before each step. */
export function until(m: ShellMatch, of: (v: ShellView) => boolean, most = 60, each: (e: GameEvent[]) => void = () => {}): GameEvent[] {
  const all: GameEvent[] = [];
  for (let i = 0; i < most * 120 && !of(see(m)); i++) {
    const e = m.step(1 / 120);
    each(e);
    all.push(...e);
  }
  expect(of(see(m)), 'it came to that').toBe(true);
  return all;
}
export const phase = (name: PhaseName) => (v: ShellView): boolean => v.phase.name === name;
/** It is somebody's turn, and they may choose. */
export const turnOf = (slot: number) => (v: ShellView): boolean => v.phase.name === 'turn' && v.up === slot && !v.move;
export const choose = (m: ShellMatch, what: string): void => m.input(0, { kind: 'choose', what });
export const key = (m: ShellMatch, k: Extract<TableInput, { kind: 'key' }>['key'], down = true): void => m.input(0, { kind: 'key', key: k, down });

export const fx = (all: readonly GameEvent[], name: string): Record<string, unknown>[] =>
  all.flatMap((e) => (e.type === 'fx' && e.name === name ? [e.data as Record<string, unknown>] : []));
export const buzzes = (all: readonly GameEvent[]): string[] => all.flatMap((e) => (e.type === 'buzz' ? [`${e.slot} ${e.kind}`] : []));

/** Picks up the saw and moves the hand to and fro, `strokes` times, 0.15 s each. */
export function sawing(m: ShellMatch, strokes = 7): GameEvent[] {
  choose(m, `item:${see(m).seats[0]!.items[0]!.id}`);
  choose(m, 'use');
  const all = run(m, 0.6);
  for (let i = 0; i < strokes; i++) {
    m.input(0, { kind: 'reach', along: i % 2 ? -1 : 1 });
    all.push(...run(m, 0.15));
  }
  return all;
}
