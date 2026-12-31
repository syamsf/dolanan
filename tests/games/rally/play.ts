import type { GameConfig, GameEvent, PlayerInput } from '../../../src/core/game.ts';
import type { Court } from '../../../src/core/rally/ball.ts';
import { RallyMatch, type RallyView, type Ring } from '../../../src/core/rally/match.ts';
import { createRng } from '../../../src/core/rng.ts';

export const PICKLE: Court = { x: 2.95, z: 5.7, net: 0.86, bounce: 0.68, kitchen: 1.9, walls: false };
export const PADEL: Court = { x: 3.9, z: 7.2, net: 0.88, bounce: 0.74, kitchen: 0, walls: true };
export const setup = (o: Partial<GameConfig> = {}): GameConfig => ({ mode: 'singles', length: 7, controllers: { 0: 'human', 2: 'ai' }, difficulty: 'normal', seed: 1, ...o });
export const see = (m: RallyMatch): RallyView => m.view.scene as RallyView;
export const flick = (x: number, y: number, ageSec = 0): PlayerInput => ({ kind: 'cut', x, y, strength: 0.6, ageSec });
const FPS = 60;

/** A pretend person: `off`: how far their timing goes wrong, s; `wrong`: how often they pick the wrong move. Those in `slots` play. */
export function play(court: Court, cfg: GameConfig, o: { off: number; wrong: number; slots?: readonly number[]; most?: number }): { m: RallyMatch; events: GameEvent[]; sec: number; hits: number } {
  const m = new RallyMatch(cfg, court);
  const rng = createRng(cfg.seed * 7 + 5);
  const events: GameEvent[] = [];
  const known = new Map<string, number>();
  let [t, hits] = [0, 0];
  for (; t < (o.most ?? 900) && m.view.winner === null; t += 1 / FPS) {
    const v = see(m);
    for (const slot of o.slots ?? [0]) {
      const mine = v.rings.filter((r) => r.slot === slot);
      const r = mine[0];
      if (!r) continue;
      const late = known.get(`${slot} ${v.hit} ${v.phase}`) ?? (rng() + rng() - 1) * o.off * 1.6;
      known.set(`${slot} ${v.hit} ${v.phase}`, late);
      if (v.phase === 'serve' ? v.since > 0.9 : r.in <= late) m.input(slot, moveFor(r, rng, o.wrong, slot));
    }
    for (const e of m.step(1 / FPS)) { events.push(e); if (e.type === 'hit') hits++; }
  }
  return { m, events, sec: t, hits };
}
function moveFor(r: Ring, rng: () => number, wrong: number, _slot: number): PlayerInput {
  const x = rng() * 1.2 - 0.6;
  if (rng() < wrong) return flick(x, rng() < 0.5 ? 1 : -1);
  if (r.way === 'down') return rng() < 0.8 ? flick(x, -1) : flick(rng() < 0.5 ? 1 : -1, 0.1);
  const u = rng();
  return u < 0.55 ? flick(x, 1) : u < 0.95 ? flick(rng() < 0.5 ? 1 : -1, 0.1) : flick(x, -1);
}
