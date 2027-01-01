import type { GameConfig, GameEvent, PlayerInput } from '../../../src/core/game.ts';
import { createRng } from '../../../src/core/rng.ts';
import { BattingMatch, type BattingView } from '../../../src/games/batting/match.ts';
import { B, KINDS } from '../../../src/games/batting/rules.ts';

export const FPS = 60;
export const setup = (o: Partial<GameConfig> = {}): GameConfig => ({ mode: 'singles', length: 2, controllers: { 0: 'human', 2: 'ai' }, difficulty: 'normal', seed: 1, ...o });
export const TWO = { controllers: { 0: 'human', 2: 'human' } } as const;
export const see = (m: BattingMatch): BattingView => m.view.scene as BattingView;
export const swing = (way: 'up' | 'left' | 'right' | 'down', strength = 0.7, ageSec = 0.03): PlayerInput => ({ kind: 'cut', x: way === 'left' ? -1 : way === 'right' ? 1 : 0, y: way === 'up' ? 1 : way === 'down' ? -1 : 0, strength, ageSec });
export const choose = (what: string): PlayerInput => ({ kind: 'choose', what });
export function run(m: BattingMatch, sec: number): GameEvent[] { const all: GameEvent[] = []; for (let i = 0; i < sec * FPS; i++) all.push(...m.step(1 / FPS)); return all; }
export function until(m: BattingMatch, is: (v: BattingView) => boolean, sec = 120): GameEvent[] { const all: GameEvent[] = []; for (let i = 0; i < sec * FPS && !is(see(m)); i++) all.push(...m.step(1 / FPS)); if (!is(see(m))) throw new Error(`it never was: ${JSON.stringify(see(m))}`); return all; }
/** s until a swing would be just right. */
export const due = (v: BattingView): number => v.fly - B.lead - v.t;
/** What the match is inside, for a test that wants it at one moment. */
export const inside = (m: BattingMatch): { kind: string; phase: string; half: 0 | 1; outs: number; points: [number, number]; runners: { m: number; from: number; to: number; home: boolean; out: boolean }[] } => m as never;

/** How a pretend person plays. `off`: how far off a swing or a throw is, s; `power`; `lets`: how often they let a bad one go by; `mixes`: they do not pitch the same twice. */
export interface Skill { off: number; power: readonly [number, number]; lets: number; mixes: boolean }
export const SKILLS = {
  good: { off: 0.045, power: [0.6, 1], lets: 0.9, mixes: true },
  usual: { off: 0.085, power: [0.35, 0.95], lets: 0.6, mixes: true },
  careless: { off: 0.14, power: [0.2, 0.9], lets: 0.25, mixes: false },
} as const satisfies Record<string, Skill>;
const ON_THE_WAY = 0.05;
export function play(cfg: GameConfig, k: Skill): { m: BattingMatch; events: GameEvent[]; sec: number } {
  const m = new BattingMatch(cfg);
  const rng = createRng(cfg.seed * 29 + 7);
  const gauss = (): number => (rng() + rng() + rng() - 1.5) * 1.15;
  const events: GameEvent[] = [];
  let [was, err, lets, done, last] = ['', 0, false, false, ''];
  let t = 0;
  for (; t < 1500 && m.view.winner === null; t += 1 / FPS) {
    const v = see(m);
    if (v.phase !== was) { was = v.phase; done = false; err = gauss() * k.off; lets = v.kind === 'bad' && rng() < k.lets; }
    if (v.phase === 'pick' && v.since > 0.8 && !done) {
      done = true;
      const kinds = v.picks.filter((x) => (!k.mixes || x !== last) && (x !== 'bad' || v.balls < 2));
      last = k.mixes ? kinds[Math.floor(rng() * kinds.length)]! : 'fast';
      m.input(0, choose(last));
    }
    if (v.phase === 'wind' && v.half === 1 && !v.threw && !done && v.since >= B.wind - B.closes + err + ON_THE_WAY) { done = true; m.input(0, swing('down', 0.6, ON_THE_WAY)); }
    if (v.phase === 'pitch' && v.half === 0 && !done && !lets && -due(v) >= err + ON_THE_WAY) { done = true; const r = rng(); m.input(0, swing(r < 0.45 ? 'up' : r < 0.85 ? 'left' : 'down', k.power[0] + rng() * (k.power[1] - k.power[0]), ON_THE_WAY)); }
    events.push(...m.step(1 / FPS));
  }
  return { m, events, sec: t };
}
export { KINDS };
