import type { GameConfig, GameEvent, PlayerInput } from '../../../src/core/game.ts';
import { createRng } from '../../../src/core/rng.ts';
import { PenaltyMatch, type PenaltyView } from '../../../src/games/penalty/match.ts';
import { HAND } from '../../../src/games/penalty/rules.ts';

export const FPS = 60;
export const setup = (o: Partial<GameConfig> = {}): GameConfig => ({ mode: 'singles', length: 5, controllers: { 0: 'human', 2: 'ai' }, difficulty: 'normal', seed: 1, ...o });
export const see = (m: PenaltyMatch): PenaltyView => m.view.scene as PenaltyView;
const PHONE = { hold: 'upright', shake: 0.3, jerk: 0.2, sec: 1.2, ageSec: 0.03 } as const;
/** A finger holds the string so far back, the phone turned so far, degrees; and lets go. */
export const draw = (pull: number, yaw = 0, pitch = 0): PlayerInput => ({ kind: 'draw', pull, yaw, pitch });
export const loose = (pull: number, yaw = 0, pitch = 0): PlayerInput => ({ kind: 'loose', pull, yaw, pitch, phone: PHONE });
export const pullFor = (power: number): number => HAND.least + power * (1 - HAND.least);
/** So far has the hand to turn for so many m. */
export const turnFor = (m: number, by: number): number => { const d = Math.abs(m); return Math.sign(m) * (d <= by * HAND.wide ? d / by : (d + HAND.more * HAND.wide) / (by + HAND.more)); };
/** As whoever keeps sees it: + is to their right. */
export const swing = (x: number, y = 0, ageSec = 0.03): PlayerInput => ({ kind: 'cut', x, y, strength: 0.6, ageSec });
export function run(m: PenaltyMatch, sec: number): GameEvent[] { const all: GameEvent[] = []; for (let i = 0; i < sec * FPS; i++) all.push(...m.step(1 / FPS)); return all; }
export function until(m: PenaltyMatch, is: (v: PenaltyView) => boolean, sec = 60): GameEvent[] { const all: GameEvent[] = []; for (let i = 0; i < sec * FPS && !is(see(m)); i++) all.push(...m.step(1 / FPS)); if (!is(see(m))) throw new Error('it never was'); return all; }
/** A whole kick by somebody who pulls for half a second, as they look at (x, y). */
export function kick(m: PenaltyMatch, slot: number, x: number, y: number, power: number): GameEvent[] {
  const all = until(m, (v) => v.phase === 'aim' && v.who === slot / 2 && v.since > 0.35);
  for (let i = 1; i <= 30; i++) { m.input(slot, draw(Math.max(0.01, (pullFor(power) * i) / 30), (turnFor(x, HAND.side) * i) / 30, (turnFor(y - 1.1, HAND.up) * i) / 30)); all.push(...m.step(1 / FPS)); }
  m.input(slot, loose(pullFor(power), turnFor(x, HAND.side), turnFor(y - 1.1, HAND.up)));
  return all.concat(until(m, (v) => v.phase === 'fly'));
}

/** How a pretend person plays. `tricks`: how often they look the other way until the last moment; `off`: how far off their aim is, m; `power`: the softest and the hardest; `sees` and `spread`: s until they throw themselves, as a clock on the wall says; `right`: how often to the right side. */
export interface Skill { tricks: number; off: number; power: readonly [number, number]; sees: number; spread: number; right: number; /** how often they bend a shot */ bends: number }
export const SKILLS = {
  good: { tricks: 0.5, off: 0.15, power: [0.4, 0.6], sees: 0.55, spread: 0.12, right: 0.95, bends: 0.8 },
  usual: { tricks: 0.1, off: 0.35, power: [0.25, 0.8], sees: 0.72, spread: 0.18, right: 0.85, bends: 0.4 },
  careless: { tricks: 0, off: 0.9, power: [0, 1], sees: 0.95, spread: 0.3, right: 0.6, bends: 0 },
} as const satisfies Record<string, Skill>;
const ON_THE_WAY = 0.05;
export function play(cfg: GameConfig, k: Skill): { m: PenaltyMatch; events: GameEvent[]; sec: number } {
  const m = new PenaltyMatch(cfg);
  const rng = createRng(cfg.seed * 23 + 11);
  const events: GameEvent[] = [];
  let plan = { kick: 0, x: 0, y: 0, first: 0, power: 0, at: 0, sec: 1 };
  let go = { kick: 0, at: 0, right: true };
  let bent = { kick: 0, at: 0, side: 0 };
  const about = (by: number): number => (rng() + rng() + rng() - 1.5) * by;
  let t = 0;
  for (; t < 900 && m.view.winner === null; t += 1 / FPS) {
    const v = see(m);
    if (v.who === 0 && (v.phase === 'aim' || v.phase === 'run') && !v.set && (v.phase === 'run' || v.since > 0.5)) {
      if (plan.kick !== v.kick) { const x = (rng() < 0.5 ? -1 : 1) * (1.4 + rng() * 0.9) + about(k.off); plan = { kick: v.kick, x, y: 0.35 + rng() * 1.3 + about(k.off), first: rng() < k.tricks ? -x : x, power: k.power[0] + rng() * (k.power[1] - k.power[0]), at: t, sec: 1.25 }; }
      const q = (t - plan.at) / plan.sec;
      const x = q < 0.75 ? plan.first * Math.min(1, q / 0.4) : plan.first + (plan.x - plan.first) * Math.min(1, (q - 0.75) / 0.2);
      const [pull, yaw, pitch] = [pullFor(plan.power) * Math.min(1, q / 0.4), turnFor(x, HAND.side), turnFor((plan.y - 1.1) * Math.min(1, q / 0.4), HAND.up)];
      m.input(0, q < 1 ? draw(Math.max(0.01, pull), yaw, pitch) : loose(pull, yaw, pitch));
    }
    if (v.who === 1 && v.phase === 'fly' && v.target) {
      if (go.kick !== v.kick) go = { kick: v.kick, at: t + k.sees + Math.abs(about(k.spread * 2)), right: rng() < k.right };
      if (!v.dive && t >= go.at + ON_THE_WAY) { const [x, y] = [-(v.target.x - v.step), v.target.y - 1.05]; m.input(0, swing(go.right ? x : -x, y, ON_THE_WAY)); }
    }
    if (v.who === 0 && v.phase === 'fly') {
      if (bent.kick !== v.kick) bent = { kick: v.kick, at: t + 0.35, side: rng() < k.bends ? -Math.sign(v.dive?.x ?? 1) : 0 };
      if (bent.side && !v.bent && t >= bent.at) { m.input(0, swing(bent.side, 0, ON_THE_WAY)); bent.side = 0; }
    }
    events.push(...m.step(1 / FPS));
  }
  return { m, events, sec: t };
}
