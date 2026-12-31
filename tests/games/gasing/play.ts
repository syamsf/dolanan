import type { GameConfig, GameEvent, PlayerInput } from '../../../src/core/game.ts';
import { createRng } from '../../../src/core/rng.ts';
import { v3 } from '../../../src/core/vec.ts';
import { GasingMatch, type GasingView } from '../../../src/games/gasing/match.ts';
import { G } from '../../../src/games/gasing/rules.ts';

export const setup = (o: Partial<GameConfig> = {}): GameConfig => ({ mode: 'doubles', length: 3, controllers: { 0: 'human', 1: 'ai', 2: 'ai', 3: 'ai' }, difficulty: 'normal', seed: 1, ...o });
export const see = (m: GasingMatch): GasingView => m.view.scene as GasingView;
export const push: PlayerInput = { kind: 'stab', strength: 0.6, ageSec: 0 };
export const flick = (x: number, y: number, ageSec = 0): PlayerInput => ({ kind: 'cut', x, y, strength: 0.6, ageSec });
/** The phone points so far to the right and up, rad. */
export const point = (x: number, y: number, speed = 60): PlayerInput => ({ kind: 'blade', way: v3(Math.sin(x) * Math.cos(y), Math.sin(y), -Math.cos(x) * Math.cos(y)), spin: v3(0, 0, 0), speed, sweep: null, aimed: true, ageSec: 0 });
/** The thumb is so far to the right and up, -1..1. */
export const thumb = (x: number, y: number): PlayerInput => ({ kind: 'pad', x, y });
export const FPS = 60;
/** Small circles, so many a second. */
export const circle = (t: number, rate: number, wide = 0.2): PlayerInput => point(Math.cos(t * rate * Math.PI * 2) * wide, Math.sin(t * rate * Math.PI * 2) * wide, 260);

/** A pretend person: `rate`: circles a second, `off`: how far from the beat they throw, s; `sharp`: how well they steer and choose when to lunge, 0..1. */
export function play(cfg: GameConfig, o: { rate: number; off: number; sharp: number }): { m: GasingMatch; events: GameEvent[]; sec: number } {
  const m = new GasingMatch(cfg);
  const rng = createRng(cfg.seed * 11 + 7);
  const events: GameEvent[] = [];
  let [t, plan, aim, next] = [0, 0, { x: 0, y: 0 }, 0];
  for (; t < 900 && m.view.winner === null; t += 1 / FPS) {
    const v = see(m);
    const me = v.tops[0]!;
    if (v.offers[0] && v.since > 0.8) m.input(0, push);
    if (v.phase === 'play' && v.people[0]) {
      if (v.t < G.wind) { m.input(0, circle(v.t, o.rate)); plan = (rng() + rng() - 1) * o.off; } else if (me.thrown === null) { if (v.t > G.wind + 0.7 && v.rings[0] && Math.abs(v.rings[0].in - plan) < 0.02) m.input(0, flick(0, -1)); } else if (me.out === null && v.t > me.thrown + G.air) {
        if ((next -= 1 / FPS) <= 0) {
          next = 0.25;
          const foe = v.tops.filter((p) => p !== me && p.thrown !== null && p.out === null).sort((a, b) => Math.hypot(a.x - me.x, a.z - me.z) - Math.hypot(b.x - me.x, b.z - me.z))[0];
          const [r, dx, dz] = [Math.hypot(me.x, me.z), (foe?.x ?? 0) - me.x, (foe?.z ?? 0) - me.z];
          const d = Math.hypot(dx, dz) || 1;
          aim = rng() > o.sharp ? { x: rng() * 2 - 1, y: rng() * 2 - 1 } : r > 1.2 ? { x: -me.x, y: -me.z } : { x: dx / d, y: dz / d };
          if (foe && d < 0.9 && rng() < o.sharp * 0.75) m.input(0, me.fury >= 100 ? flick(0, 1) : flick(dx / d, -dz / d));
        }
        m.input(0, thumb(aim.x, -aim.y));
      }
    }
    events.push(...m.step(1 / FPS));
  }
  return { m, events, sec: t };
}
