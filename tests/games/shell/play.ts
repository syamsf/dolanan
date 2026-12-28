import { expect } from 'vitest';
import type { GameConfig, GameEvent, TableInput } from '../../../src/core/game.ts';
import { ShellMatch, type PhaseName, type ShellView } from '../../../src/games/shell/match.ts';
import type { ShellKind } from '../../../src/games/shell/rules.ts';
import type { TableState } from '../../../src/shared/protocol.ts';

type Who = 'human' | 'ai';
/** `load`: each load in turn, the last one for all that follow. */
export function make(o: { a?: Who; seed?: number; load?: ShellKind[][] } = {}): ShellMatch {
  const cfg: GameConfig = { mode: 'singles', length: 1, controllers: { 0: o.a ?? 'human', 2: 'ai' }, difficulty: 'normal', seed: o.seed ?? 1 };
  const loads = o.load ? [...o.load] : null;
  return new ShellMatch(cfg, loads ? { load: () => [...(loads.length > 1 ? loads.shift()! : loads[0]!)] } : undefined);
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
