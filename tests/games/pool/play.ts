import type { GameConfig, GameEvent, PlayerInput } from '../../../src/core/game.ts';
import { PoolMatch, type PoolView } from '../../../src/games/pool/match.ts';
import { think } from '../../../src/games/pool/brain.ts';
import { AIM } from '../../../src/games/pool/rules.ts';
import { createRng } from '../../../src/core/rng.ts';
import { v3 } from '../../../src/core/vec.ts';

export const setup = (o: Partial<GameConfig> = {}): GameConfig => ({ mode: 'singles', length: 4, controllers: { 0: 'human', 2: 'ai' }, difficulty: 'normal', seed: 1, ...o });
export const see = (m: PoolMatch): PoolView => m.view.scene as PoolView;
export const push = (strength: number): PlayerInput => ({ kind: 'stab', strength, ageSec: 0 });
export const flick = (x: number, y: number): PlayerInput => ({ kind: 'cut', x, y, strength: 0.6, ageSec: 0 });
/** The phone points so far to the right, rad. */
export const point = (yaw: number, speed = 10): PlayerInput => ({ kind: 'blade', way: v3(Math.sin(yaw), 0, -Math.cos(yaw)), spin: v3(0, 0, 0), speed, sweep: null, aimed: true, ageSec: 0 });
export const FPS = 60;
export function run(m: PoolMatch, sec: number, each: (v: PoolView) => void = () => {}): GameEvent[] {
  const all: GameEvent[] = [];
  for (let i = 0; i < sec * FPS; i++) { each(see(m)); all.push(...m.step(1 / FPS)); }
  return all;
}
export function until(m: PoolMatch, is: (v: PoolView) => boolean, sec = 60): GameEvent[] {
  const all: GameEvent[] = [];
  for (let i = 0; i < sec * FPS; i++) { if (is(see(m))) return all; all.push(...m.step(1 / FPS)); }
  throw new Error('never');
}

/** A pretend person with a phone: they aim as `think` says, `off` rad wrong at most, and push. */
export function play(cfg: GameConfig, o: { off: number }): { m: PoolMatch; sec: number; events: GameEvent[] } {
  const m = new PoolMatch(cfg);
  const rng = createRng(cfg.seed * 13 + 3);
  const events: GameEvent[] = [];
  let [t, plan, at, yaw, calm] = [0, null as ReturnType<typeof think> | null, -1, 0, 0];
  for (; t < 1500 && m.view.winner === null; t += 1 / FPS) {
    const v = see(m);
    if (v.phase === 'pick' && v.since > 1) m.input(0, push(0.5));
    if (v.phase === 'aim' && v.turn === 0 && v.people[0]) {
      if (at !== v.shots) { at = v.shots; plan = null; yaw = 0; }
      if (!plan) { plan = think(m.balls, m.balls.filter((b) => v.goals.includes(b.id)), 0, v.shots === 0, { sure: 1, clever: 0, rules: {} }, rng); plan.turn += (rng() + rng() - 1) * o.off; }
      const off = Math.atan2(Math.sin(plan.turn - v.shot.turn), Math.cos(plan.turn - v.shot.turn));
      yaw += Math.max(-1.2, Math.min(1.2, (off / AIM.gain) * 3)) / FPS;
      m.input(0, point(yaw));
      calm = Math.abs(off) < 0.004 ? calm + 1 / FPS : 0;
      if (calm > 0.5 || v.since > 15) { m.input(0, push(Math.max(0, (plan.power - 0.16) / 0.84))); calm = 0; }
    }
    events.push(...m.step(1 / FPS));
  }
  return { m, sec: t, events };
}
