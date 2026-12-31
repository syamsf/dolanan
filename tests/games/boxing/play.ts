import type { GameConfig, GameEvent, PlayerInput } from '../../../src/core/game.ts';
import { createRng } from '../../../src/core/rng.ts';
import { BoxMatch, type BoxView } from '../../../src/games/boxing/match.ts';

export const setup = (o: Partial<GameConfig> = {}): GameConfig => ({ mode: 'singles', length: 3, controllers: { 0: 'human', 2: 'ai' }, difficulty: 'normal', seed: 1, ...o });
export const see = (m: BoxMatch): BoxView => m.view.scene as BoxView;
export const flick = (x: number, y: number): PlayerInput => ({ kind: 'cut', x, y, strength: 0.6 });
export const push: PlayerInput = { kind: 'stab', strength: 0.6 };
export const hold = (x: number, y = 0): PlayerInput => ({ kind: 'hold', x, y });

/** A pretend person: `sees`: how often they see a punch come and lean the right way; `reads`: how often they pick the right punch for the cover; `rate`: punches a second. */
export function play(cfg: GameConfig, o: { sees: number; reads: number; rate: number }): { m: BoxMatch; events: GameEvent[]; sec: number } {
  const m = new BoxMatch(cfg);
  const rng = createRng(cfg.seed * 7 + 5);
  const events: GameEvent[] = [];
  let [t, was, leans] = [0, -1, false];
  for (; t < 600 && m.view.winner === null; t += 1 / 60) {
    const v = see(m);
    const [a, b] = v.boxers;
    if (b.punch && b.punch.t < was) leans = rng() < o.sees;
    was = b.punch?.t ?? 9;
    const comes = b.punch && b.punch.t > -0.24 && b.punch.t < 0.05;
    m.input(0, hold(comes && leans ? (b.punch!.hand === 'R' ? 1 : -1) : 0));
    if (!comes && !a.punch && a.breath > 22 && rng() < o.rate / 60) {
      const u = rng();
      const right = b.open > 0 ? flick(u < 0.5 ? 1 : -1, 0) : b.cover === 'high' ? (u < 0.6 ? flick(0, -1) : flick(-1, 0)) : u < 0.5 ? push : flick(1, 0);
      m.input(0, rng() < o.reads ? right : u < 0.4 ? push : u < 0.6 ? flick(0, -1) : u < 0.8 ? flick(1, 0) : flick(0, 1));
    }
    events.push(...m.step(1 / 60));
  }
  return { m, events, sec: t };
}
