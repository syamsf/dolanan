import type { GameConfig, GameEvent, PlayerInput } from '../../../src/core/game.ts';
import { createRng } from '../../../src/core/rng.ts';
import { v3 } from '../../../src/core/vec.ts';
import { SendokMatch, type SendokView } from '../../../src/games/sendok/match.ts';
import { pilot } from '../../../src/games/sendok/race.ts';
import { HAND, S, type Skill } from '../../../src/games/sendok/rules.ts';

export const FPS = 60;
export const setup = (o: Partial<GameConfig> = {}): GameConfig => ({ mode: 'doubles', length: 3, controllers: { 0: 'human', 1: 'ai', 2: 'ai', 3: 'ai' }, difficulty: 'normal', seed: 1, ...o });
export const RELAY = { special: true } as const;
export const see = (m: SendokMatch): SendokView => m.view.scene as SendokView;
/** The phone lies so, degrees: + its right side, or its top, is lower. */
export const lies = (x: number, y = 0): PlayerInput => ({ kind: 'blade', way: v3(0, 0, -1), spin: v3(0, 0, 0), speed: 0, sweep: null, aimed: true, ageSec: 0.03, lies: { x, y } });
export const thumb = (y: number): PlayerInput => ({ kind: 'pad', x: 0, y });
export function run(m: SendokMatch, sec: number, each: () => void = () => {}): GameEvent[] { const all: GameEvent[] = []; for (let i = 0; i < sec * FPS; i++) { each(); all.push(...m.step(1 / FPS)); } return all; }
export function until(m: SendokMatch, is: (v: SendokView) => boolean, each: () => void = () => {}, sec = 120): GameEvent[] { const all: GameEvent[] = []; for (let i = 0; i < sec * FPS && !is(see(m)); i++) { each(); all.push(...m.step(1 / FPS)); } if (!is(see(m))) throw new Error(`it never was: ${JSON.stringify(see(m))}`); return all; }

/** How pretend people carry it. */
export const HANDS = {
  good: { dare: 0.9, shake: 0.06, care: 1, slip: 0.02 },
  usual: { dare: 0.5, shake: 0.22, care: 0.7, slip: 0.1 },
  careless: { dare: 1, shake: 0.4, care: 0, slip: 0.16 },
} as const satisfies Record<string, Skill>;
/** What a hand does for the marble of that racer, with a phone that is held askew and whose news comes some pictures late. */
export function carries(m: SendokMatch, slot: number, k: Skill, seed: number, askew = { x: 4, y: -7 }, late = 4): () => void {
  const rng = createRng(seed * 31 + slot);
  const on: PlayerInput[][] = [];
  let clock = 0;
  return () => {
    const v = see(m);
    clock += 1 / FPS;
    const mine = v.men.filter((x) => x.hand === slot).find((x) => x.does !== 'wait' && !(v.relay && x.slot % 2 === 0 && x.does === 'done'));
    if (!mine || v.phase !== 'race') return m.input(slot, lies(askew.x, askew.y));
    const i = pilot(m.men[mine.slot]!, k, 1 / FPS, clock, rng, v.way, v.relay ? S.leg : S.long);
    on.push([lies(askew.x + i.tx * HAND.tilt, askew.y + i.ty * HAND.tilt), thumb(i.walk ? (i.run ? 1 : 0.5) : 0)]);
    if (on.length > late) for (const x of on.shift()!) m.input(slot, x);
  };
}
export function play(cfg: GameConfig, k: Skill): { m: SendokMatch; events: GameEvent[]; sec: number } {
  const m = new SendokMatch(cfg);
  const hand = carries(m, 0, k, cfg.seed);
  const events: GameEvent[] = [];
  let t = 0;
  for (; t < 400 && m.view.winner === null; t += 1 / FPS) { hand(); events.push(...m.step(1 / FPS)); }
  return { m, events, sec: t };
}
