import type { GameConfig, GameEvent, PlayerInput } from '../../../src/core/game.ts';
import { createRng } from '../../../src/core/rng.ts';
import { v3 } from '../../../src/core/vec.ts';
import { BasketMatch, type BasketView } from '../../../src/games/basket/match.ts';
import { STEER } from '../../../src/games/basket/rules.ts';

export const setup = (o: Partial<GameConfig> = {}): GameConfig => ({ mode: 'singles', length: 11, controllers: { 0: 'human', 2: 'ai' }, difficulty: 'normal', seed: 1, ...o });
export const see = (m: BasketMatch): BasketView => m.view.scene as BasketView;
export const flick = (x: number, y: number, ageSec = 0): PlayerInput => ({ kind: 'cut', x, y, strength: 0.6, ageSec });
/** The phone points so far to the right and up, as parts of a full run. */
export const point = (x: number, y: number): PlayerInput => { const [a, b] = [x * STEER.full, y * STEER.full]; return { kind: 'blade', way: v3(Math.sin(a) * Math.cos(b), Math.sin(b), -Math.cos(a) * Math.cos(b)), spin: v3(0, 0, 0), speed: 20, sweep: null, aimed: true, ageSec: 0 }; };
export const FPS = 60;

/** A pretend person with a phone. `off`: how far from the best moment they shoot, s; `sees`: how often they do the right thing in time, 0..1. */
export function play(cfg: GameConfig, o: { off: number; sees: number }): { m: BasketMatch; events: GameEvent[]; sec: number } {
  const m = new BasketMatch(cfg);
  const rng = createRng(cfg.seed * 19 + 3);
  const events: GameEvent[] = [];
  let [t, next, plan, seen] = [0, 0, 0, ''];
  for (; t < 600 && m.view.winner === null; t += 1 / FPS) {
    const v = see(m);
    const me = v.bodies[0]!;
    if (v.phase === 'play' && v.people[0]) {
      const own = v.ball.is === 'held' && v.ball.by === 0;
      const ring = v.rings.find((r) => r.slot === 0);
      if (own && ring?.way === 'down') { if (ring.in <= plan) m.input(0, flick(0, -1)); } else if (own) {
        const l = Math.hypot(me.x, me.z);
        m.input(0, v.clear ? point(0, -1) : l > 4.2 ? point(-me.x * 0.3, 1) : point(0, l > 2.4 ? 0.8 : 0));
        if ((next -= 1 / FPS) <= 0) {
          next = 0.6;
          plan = (rng() + rng() - 1) * o.off;
          const foe = Math.hypot(v.bodies[2]!.x - me.x, v.bodies[2]!.z - me.z);
          if (!v.clear && rng() < o.sees) m.input(0, l < 2.4 || (l < 4.6 && foe > 1.2) || v.clock < 3 ? flick(0, 1) : flick(rng() < 0.5 ? -1 : 1, 0));
        }
      } else {
        m.input(0, point(0, 0));
        const key = ring ? `${ring.way} ${Math.floor(v.since * 1.2)}` : '';
        if (ring && ring.in < 0.05 && key !== seen) { seen = key; if (rng() < o.sees) m.input(0, ring.way === 'up' ? flick(0, 1) : flick(1, 0)); }
      }
    }
    events.push(...m.step(1 / FPS));
  }
  return { m, events, sec: t };
}
