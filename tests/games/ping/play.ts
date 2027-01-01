import type { GameConfig, GameEvent, PlayerInput } from '../../../src/core/game.ts';
import { createRng } from '../../../src/core/rng.ts';
import { PingMatch, type PingView } from '../../../src/games/ping/match.ts';

export const setup = (o: Partial<GameConfig> = {}): GameConfig => ({ mode: 'singles', length: 7, controllers: { 0: 'human', 2: 'ai' }, difficulty: 'normal', seed: 1, ...o });
export const see = (m: PingMatch): PingView => m.view.scene as PingView;
export const flick = (x: number, y: number, ageSec = 0): PlayerInput => ({ kind: 'cut', x, y, strength: 0.6, ageSec });

/** A pretend person: `off`: how far their timing goes wrong, s; `wrong`: how often they do not look at the spin. */
export function play(cfg: GameConfig, o: { off: number; wrong: number; /** how often they are quite out of time, as people are who are well in time otherwise */ wild?: number; slots?: readonly number[] }): { m: PingMatch; events: GameEvent[]; sec: number } {
  const m = new PingMatch(cfg);
  const rng = createRng(cfg.seed * 7 + 5);
  const events: GameEvent[] = [];
  let [t, key, late] = [0, '', 0];
  for (; t < 900 && m.view.winner === null; t += 1 / 60) {
    const v = see(m);
    const r = v.rings[0];
    if (r && (o.slots ?? [0]).includes(r.slot)) {
      if (key !== `${v.hit} ${v.phase}`) [key, late] = [`${v.hit} ${v.phase}`, o.wild && rng() < o.wild ? (rng() < 0.6 ? 1 : -1) * (0.13 + rng() * 0.15) : (rng() + rng() - 1) * o.off * 1.6];
      if (v.phase === 'serve' ? v.since > 0.9 : r.in <= late) {
        const side = rng() < 0.5 ? -1 : 1;
        const blind = rng() < o.wrong;
        m.input(r.slot, !blind && r.way === 'up' && v.spin === 'back' ? flick(side * 0.6, 1) : rng() < 0.55 ? flick(side * 0.7, 1) : blind && rng() < 0.5 ? flick(0, -1) : flick(side, 0.1));
      }
    }
    events.push(...m.step(1 / 60));
  }
  return { m, events, sec: t };
}
