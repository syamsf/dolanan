import type { GameConfig, GameEvent, PlayerInput } from '../../../src/core/game.ts';
import { createRng } from '../../../src/core/rng.ts';
import { KelerengMatch, type KelerengView } from '../../../src/games/kelereng/match.ts';
import { near } from '../../../src/games/kelereng/row.ts';
import { HAND } from '../../../src/games/kelereng/rules.ts';

export const FPS = 60;
export const setup = (o: Partial<GameConfig> = {}): GameConfig => ({ mode: 'doubles', length: 3, controllers: { 0: 'human', 1: 'ai', 2: 'ai', 3: 'ai' }, difficulty: 'normal', seed: 1, ...o });
export const see = (m: KelerengMatch): KelerengView => m.view.scene as KelerengView;
/** A finger holds the string so far back, the phone turned so far, degrees; and lets go. */
export const draw = (pull: number, yaw = 0): PlayerInput => ({ kind: 'draw', pull, yaw, pitch: 0 });
export const loose = (pull: number, yaw = 0): PlayerInput => ({ kind: 'loose', pull, yaw, pitch: 0, phone: { hold: 'upright', shake: 0.3, jerk: 0.2, sec: 1.2, ageSec: 0.03 } });
export const pullFor = (power: number): number => HAND.least + power * (1 - HAND.least);
/** So far has the hand to turn for so much of the aim, degrees. */
export function yawFor(rad: number): number {
  const d = (Math.abs(rad) * 180) / Math.PI;
  const fine = HAND.fine * HAND.wide;
  return Math.sign(rad) * (d <= fine ? d / HAND.fine : (d + HAND.more * HAND.wide) / (HAND.fine + HAND.more));
}
export function run(m: KelerengMatch, sec: number, each: (v: KelerengView) => void = () => {}): GameEvent[] { const all: GameEvent[] = []; for (let i = 0; i < sec * FPS; i++) { each(see(m)); all.push(...m.step(1 / FPS)); } return all; }
/** On until that is so. */
export function until(m: KelerengMatch, is: (v: KelerengView) => boolean, sec = 60): GameEvent[] { const all: GameEvent[] = []; for (let i = 0; i < sec * FPS && !is(see(m)); i++) all.push(...m.step(1 / FPS)); if (!is(see(m))) throw new Error('it never was'); return all; }
/** The sign is picked, and it is that player's turn: the other people throw too short. */
export function turnOf(m: KelerengMatch, slot: number, throws: boolean | null = null): GameEvent[] {
  return until(m, (v) => { if (v.phase === 'suit') for (const s of [0, 1, 2, 3]) m.input(s, { kind: 'choose', what: 'card:0' }); if (v.phase === 'aim' && v.turn !== slot) { m.input(v.turn, draw(0.3)); m.input(v.turn, loose(0.3)); } return v.phase === 'aim' && v.turn === slot && v.since > v.ready + 0.05 && (throws === null || v.throws === throws); }, 300);
}

/**
 * A pretend person with a phone who plays a whole match. `off`: how far off their aim is, rad. They pull and turn over a second, as people do, and let go as the circle comes to where they want it,
 * `times` s too early or too late (a spread).
 */
export function play(cfg: GameConfig, off: number, times = 0.1): { m: KelerengMatch; events: GameEvent[]; sec: number } {
  const m = new KelerengMatch(cfg);
  const rng = createRng(cfg.seed * 13 + 5);
  const events: GameEvent[] = [];
  const gauss = (): number => (rng() + rng() + rng() - 1.5) * 2;
  let [was, lets]: [number, number | null] = [0, null];
  let [t, plan, began]: [number, { turn: number; power: number } | null, { t: number; aim: number }] = [0, null, { t: 0, aim: 0 }];
  for (; t < 1200 && m.view.winner === null; t += 1 / FPS) {
    const v = see(m);
    if (v.phase === 'suit' && !v.picked[0] && v.since > 1) m.input(0, { kind: 'choose', what: `card:${Math.floor(rng() * 3)}` });
    if (v.phase !== 'aim' || v.turn !== 0 || v.since < v.ready + 0.6) plan = null;
    else {
      if (!plan) { plan = m.game.think(off, rng); began = { t, aim: v.aim }; lets = null; was = 0; }
      const k = Math.min(1, (t - began.t) / 1);
      const yaw = yawFor(near(plan.turn, began.aim)) * k;
      const pull = pullFor(plan.power);
      // A flick goes at once; a throw when the circle crosses the place. Nobody sees that before it comes, but everybody can wait for the next time.
      const by = (v.power ?? 0) - plan.power;
      if (k >= 1 && lets === null && v.throws && v.shown >= 1) { if (was * by < 0 || t - began.t > 5) lets = t + 0.95 + gauss() * times; } else if (k >= 1 && lets === null) lets = t + 0.3 * rng();
      was = k >= 1 ? by : 0;
      if (lets === null || t < lets) m.input(0, draw(Math.max(0.01, pull * k), yaw));
      else m.input(0, loose(pull, yaw));
    }
    events.push(...m.step(1 / FPS));
  }
  return { m, events, sec: t };
}
