import type { GameConfig, GameEvent, PlayerInput } from '../../../src/core/game.ts';
import { createRng } from '../../../src/core/rng.ts';
import { BoxMatch, type BoxView } from '../../../src/games/boxing/match.ts';

export const setup = (o: Partial<GameConfig> = {}): GameConfig => ({ mode: 'singles', length: 2, controllers: { 0: 'human', 2: 'ai' }, difficulty: 'normal', seed: 1, ...o });
export const see = (m: BoxMatch): BoxView => m.view.scene as BoxView;
export const flick = (x: number, y: number, strength = 0.4): PlayerInput => ({ kind: 'cut', x, y, strength });
export const shove = (strength = 0.7, dip?: number): PlayerInput => ({ kind: 'stab', strength, ...(dip === undefined ? {} : { dip }) });
export const push: PlayerInput = shove();
export const hold = (x: number, y = 0): PlayerInput => ({ kind: 'hold', x, y });

/**
 * A pretend person, as quick and as strong as the one of the stored matches. `sees`: how often they see a hard punch come and dodge the right way; `reads`: how often they hit where it is open;
 * `rate`: punches a second while they have breath; `hooks`: nothing else.
 */
export interface Pretend { sees: number; reads: number; rate: number; hooks?: true; /** punches on while a hard one comes, and ducks it whatever it is, as in the matches of 2027-01-01 */ rash?: true; /** ... and also when out of breath */ tireless?: true; /** stands still and guards while anything comes */ holds?: true }
export function play(cfg: GameConfig, o: Pretend): { m: BoxMatch; events: GameEvent[]; sec: number } {
  const m = new BoxMatch(cfg);
  const rng = createRng(cfg.seed * 7 + 5);
  const events: GameEvent[] = [];
  const strong = (): number => 0.1 + 0.75 * rng(); // of swings
  const at = { hook: (): PlayerInput => flick(rng() < 0.5 ? 1 : -1, 0, strong()), straight: (): PlayerInput => shove(0.15 + 0.5 * rng()), upper: (): PlayerInput => flick(0, 1, strong()), low: (): PlayerInput => shove(0.15 + 0.5 * rng(), 15) };
  let [t, was, dodges, next] = [0, -1, false, 1];
  for (; t < 600 && m.view.winner === null; t += 1 / 60) {
    const v = see(m);
    const [a, b] = v.boxers;
    const p = b.punch?.heavy ? b.punch : null;
    if (p && p.t < was) dodges = rng() < o.sees;
    was = p?.t ?? 9;
    const comes = p && p.t > -0.3 && p.t < 0.05;
    m.input(0, o.rash ? hold(0, comes && dodges ? 1 : 0) : hold(comes && dodges ? (p.hand === 'R' ? 1 : -1) : 0));
    next -= 1 / 60;
    if (a.state === 'down' || a.state === 'rise') { if (o.rate > 0 && a.state === 'down' && next <= 0) { m.input(0, at.hook()); next = 0.55; } } else if (o.rate > 0 && v.phase === 'fight' && (o.rash || !(p && p.t < 0.05)) && !(o.holds && b.punch && b.punch.t < 0.05) && next <= 0 && (o.tireless || a.breath > 0.25 || rng() < 0.01)) {
      const u = rng(), open = v.opens[0];
      const right = open === 'tight' ? (u < 0.6 ? at.hook() : at.low()) : open === 'wide' ? at.straight() : open === 'low' ? at.hook() : at.hook();
      m.input(0, o.hooks || rng() < o.reads ? (o.hooks ? at.hook() : right) : u < 0.4 ? at.hook() : u < 0.7 ? at.straight() : u < 0.85 ? at.upper() : at.low());
      next = (0.5 + rng()) / o.rate;
    }
    events.push(...m.step(1 / 60));
  }
  return { m, events, sec: t };
}
