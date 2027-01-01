import type { GameConfig, GameEvent, PlayerInput } from '../../../src/core/game.ts';
import { createRng } from '../../../src/core/rng.ts';
import { v3 } from '../../../src/core/vec.ts';
import { SendokMatch, type SendokView } from '../../../src/games/sendok/match.ts';
import { pilot } from '../../../src/games/sendok/race.ts';
import { S } from '../../../src/games/sendok/rules.ts';

export const FPS = 60;
export const setup = (o: Partial<GameConfig> = {}): GameConfig => ({ mode: 'doubles', length: 3, controllers: { 0: 'human', 1: 'ai', 2: 'ai', 3: 'ai' }, difficulty: 'normal', seed: 1, ...o });
export const RELAY = { special: true } as const;
export const see = (m: SendokMatch): SendokView => m.view.scene as SendokView;
/** The phone lies so, degrees: + its right side, or its top, is lower. */
export const lies = (x: number, y = 0): PlayerInput => ({ kind: 'blade', way: v3(0, 0, -1), spin: v3(0, 0, 0), speed: 0, sweep: null, aimed: true, ageSec: 0.03, lies: { x, y } });
export const thumb = (y: number): PlayerInput => ({ kind: 'pad', x: 0, y });
export function run(m: SendokMatch, sec: number, each: () => void = () => {}): GameEvent[] { const all: GameEvent[] = []; for (let i = 0; i < sec * FPS; i++) { each(); all.push(...m.step(1 / FPS)); } return all; }
export function until(m: SendokMatch, is: (v: SendokView) => boolean, each: () => void = () => {}, sec = 120): GameEvent[] { const all: GameEvent[] = []; for (let i = 0; i < sec * FPS && !is(see(m)); i++) { each(); all.push(...m.step(1 / FPS)); } if (!is(see(m))) throw new Error(`it never was: ${JSON.stringify(see(m))}`); return all; }

/**
 * How pretend people carry it. `drift`: how far a hand wanders off level while its owner looks at the screen, degrees (a spread), and `shake`: how it trembles; `sees`: s until they answer to what
 * the marble does, and `turns`: how far they tilt against it, degrees, when it is at the rim. `dare`: how much they run, and `care`: how surely they slow down.
 */
export interface Real { drift: number; shake: number; sees: number; turns: number; dare: number; care: number }
export const HANDS = {
  good: { drift: 3, shake: 0.6, sees: 0.2, turns: 28, dare: 0.8, care: 1 },
  usual: { drift: 5.5, shake: 1, sees: 0.28, turns: 26, dare: 0.45, care: 0.7 },
  careless: { drift: 8.5, shake: 1.6, sees: 0.36, turns: 30, dare: 0.9, care: 0.1 },
} as const satisfies Record<string, Real>;
/** What a hand does for the marble of that racer, with a phone that is held askew. */
export function carries(m: SendokMatch, slot: number, k: Real, seed: number, askew = { x: 4, y: -7 }): () => void {
  const rng = createRng(seed * 31 + slot);
  const gauss = (): number => (rng() + rng() + rng() - 1.5) * 2;
  const off = { x: 0, y: 0 };
  const seen: { x: number; y: number; ux: number; uy: number }[] = [];
  let clock = 0;
  return () => {
    const v = see(m);
    clock += 1 / FPS;
    for (const c of ['x', 'y'] as const) off[c] += (-off[c] / 1.6) / FPS + gauss() * k.drift * Math.sqrt(2 / 1.6 / FPS);
    const mine = v.men.filter((x) => x.hand === slot).find((x) => x.does !== 'wait' && !(v.relay && x.slot % 2 === 0 && x.does === 'done'));
    const [x0, y0] = [askew.x + off.x + gauss() * k.shake, askew.y + off.y + gauss() * k.shake];
    if (!mine || v.phase !== 'race') return m.input(slot, lies(x0, y0));
    const r = m.men[mine.slot]!;
    seen.push({ x: r.mx, y: r.my, ux: r.ux, uy: r.uy });
    const q = seen[Math.max(0, seen.length - 1 - Math.round(k.sees * FPS))]!;
    const pass = mine.does === 'pass' && mine.t > 0.5;
    const i = pilot(r, { dare: k.dare, shake: 0, care: k.care, slip: 0 }, 1 / FPS, clock, rng, v.way, v.relay ? S.leg : S.long);
    m.input(slot, lies(x0 - k.turns * (q.x + 0.12 * q.ux), y0 + (pass ? 17 : -k.turns * (q.y + 0.12 * q.uy))));
    m.input(slot, thumb(i.walk ? (i.run ? 1 : 0.5) : 0));
  };
}
export function play(cfg: GameConfig, k: Real): { m: SendokMatch; events: GameEvent[]; sec: number } {
  const m = new SendokMatch(cfg);
  const hand = carries(m, 0, k, cfg.seed);
  const events: GameEvent[] = [];
  let t = 0;
  for (; t < 400 && m.view.winner === null; t += 1 / FPS) { hand(); events.push(...m.step(1 / FPS)); }
  return { m, events, sec: t };
}
