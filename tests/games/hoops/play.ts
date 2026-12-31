import type { GameConfig, GameEvent, PlayerInput } from '../../../src/core/game.ts';
import { createRng } from '../../../src/core/rng.ts';
import { v3 } from '../../../src/core/vec.ts';
import { HoopsMatch, type HoopsView } from '../../../src/games/hoops/match.ts';

export const setup = (o: Partial<GameConfig> = {}): GameConfig => ({ mode: 'doubles', length: 15, controllers: { 0: 'human', 1: 'ai', 2: 'ai', 3: 'ai' }, difficulty: 'normal', seed: 1, ...o });
export const see = (m: HoopsMatch): HoopsView => m.view.scene as HoopsView;
export const flick = (y: number, ageSec = 0): PlayerInput => ({ kind: 'cut', x: 0, y, strength: 0.6, ageSec });
/** The phone's top is so far up, -1..1. */
export const tilt = (y: number): PlayerInput => ({ kind: 'blade', way: v3(0, y, -Math.sqrt(1 - y * y)), spin: v3(0, 0, 0), speed: 0, sweep: null, aimed: true, ageSec: 0 });
export const FPS = 60;

/** A pretend person with a phone: they lower it when there is a ball, and flick when the ring closes, `off` s wrong at most; `slow`: how long they take to lower it. */
export function play(cfg: GameConfig, o: { off: number; slow: number; slots?: readonly number[] }): { m: HoopsMatch; events: GameEvent[]; sec: number } {
  const m = new HoopsMatch(cfg);
  const rng = createRng(cfg.seed * 7 + 5);
  const events: GameEvent[] = [];
  const at = new Map((o.slots ?? [0]).map((s) => [s, { since: 0, plan: 0, up: 0.3 }]));
  let t = 0;
  for (; t < 400 && m.view.winner === null; t += 1 / FPS) {
    for (const r of see(m).rings) {
      if (!(o.slots ?? [0]).includes(r.slot)) continue;
      const h = at.get(r.slot)!;
      if (r.way === 'hold') { if ((h.since += 1 / FPS) > o.slow) { h.up = -0.5; h.since = 0; h.plan = (rng() + rng() - 1) * o.off; } } else if (r.in <= h.plan) { h.up = 0.3; m.input(r.slot, flick(1)); }
    }
    for (const [s, h] of at) m.input(s, tilt(h.up));
    events.push(...m.step(1 / FPS));
  }
  return { m, events, sec: t };
}
