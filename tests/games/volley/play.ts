import type { GameConfig, GameEvent, PlayerInput } from '../../../src/core/game.ts';
import { createRng } from '../../../src/core/rng.ts';
import { VolleyMatch, type VolleyView } from '../../../src/games/volley/match.ts';

export const setup = (o: Partial<GameConfig> = {}): GameConfig => ({ mode: 'singles', length: 5, controllers: { 0: 'human', 2: 'ai' }, difficulty: 'normal', seed: 1, ...o });
export const see = (m: VolleyMatch): VolleyView => m.view.scene as VolleyView;
export const flick = (x: number, y: number, ageSec = 0): PlayerInput => ({ kind: 'cut', x, y, strength: 0.6, ageSec });

/** A pretend person: `off`: how far their timing goes wrong, s; `skips`: how often they do nothing at all. */
export function play(cfg: GameConfig, o: { off: number; skips: number; slots?: readonly number[] }): { m: VolleyMatch; events: GameEvent[]; sec: number } {
  const m = new VolleyMatch(cfg);
  const rng = createRng(cfg.seed * 7 + 5);
  const events: GameEvent[] = [];
  const plans = new Map<string, number>();
  let t = 0;
  for (; t < 900 && m.view.winner === null; t += 1 / 60) {
    const v = see(m);
    for (const r of v.rings) {
      if (!(o.slots ?? [0]).includes(r.slot)) continue;
      const key = `${r.slot} ${v.hit} ${v.phase} ${r.way}`;
      if (!plans.has(key)) plans.set(key, rng() < o.skips ? -9 : (rng() + rng() - 1) * o.off * 1.6);
      if (v.phase === 'serve' && v.toss === null ? v.since > 0.9 : r.in <= plans.get(key)!) { m.input(r.slot, r.way === 'up' ? flick(0.1, 1) : flick(rng() * 2 - 1, -0.6)); plans.set(key, -9); }
    }
    events.push(...m.step(1 / 60));
  }
  return { m, events, sec: t };
}
