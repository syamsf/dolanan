import type { GameConfig, GameEvent, PlayerInput } from '../../../src/core/game.ts';
import { createRng } from '../../../src/core/rng.ts';
import { TambangMatch, type TambangView } from '../../../src/games/tambang/match.ts';

export const FPS = 60;
export const setup = (o: Partial<GameConfig> = {}): GameConfig => ({ mode: 'singles', length: 3, controllers: { 0: 'human', 2: 'ai' }, difficulty: 'normal', seed: 1, ...o });
/** One person with a computer beside them, as Solo 2v2 begins it. */
export const PAIR: Partial<GameConfig> = { mode: 'doubles', pair: true, controllers: { 0: 'human', 1: 'human', 2: 'ai', 3: 'ai' } };
export const see = (m: TambangMatch): TambangView => m.view.scene as TambangView;
/** A phone is pulled, and its button goes down or up. */
export const pull = (ageSec = 0.03): PlayerInput => ({ kind: 'cut', x: 0.1, y: 1, strength: 0.6, ageSec });
export const press = (down: boolean): PlayerInput => ({ kind: 'choose', what: `brace:${down ? 'down' : 'up'}` });
export function run(m: TambangMatch, sec: number): GameEvent[] { const all: GameEvent[] = []; for (let i = 0; i < sec * FPS; i++) all.push(...m.step(1 / FPS)); return all; }
export function until(m: TambangMatch, is: (v: TambangView) => boolean, sec = 60): GameEvent[] { const all: GameEvent[] = []; for (let i = 0; i < sec * FPS && !is(see(m)); i++) all.push(...m.step(1 / FPS)); if (!is(see(m))) throw new Error('it never was'); return all; }

/** How a pretend person plays: after how long, s, more or less, they see something; and how often they see it at all. */
export interface Hand { slow: number; spread: number; sees: number; /** pulls whenever it likes, and never digs in */ wild?: true }
export const HANDS = { good: { slow: 0.22, spread: 0.1, sees: 0.95 }, usual: { slow: 0.29, spread: 0.26, sees: 0.66 }, careless: { slow: 0, spread: 0, sees: 0, wild: true } } as const satisfies Record<string, Hand>;
/** The news of a phone comes so late, s. */
const ON_THE_WAY = 0.05;
/** A pretend person in the first seat plays a whole match with a phone. */
export function play(cfg: GameConfig, hand: Hand): { m: TambangMatch; events: GameEvent[]; sec: number } {
  const m = new TambangMatch(cfg);
  const rng = createRng(cfg.seed * 17 + 3);
  const events: GameEvent[] = [];
  let [down, came, open] = [false, null as { at: number; sees: boolean } | null, null as { at: number; sees: boolean; done: boolean } | null];
  let t = 0;
  for (; t < 900 && m.view.winner === null; t += 1 / FPS) {
    const v = see(m);
    const me = v.men.find((x) => x.slot === 0)!;
    const after = (): number => t + hand.slow + rng() * hand.spread;
    if (v.phase === 'pull' && hand.wild) { if (rng() < 0.05) m.input(0, pull(ON_THE_WAY)); }
    else if (v.phase === 'pull') {
      const opens = v.opens[1] !== null && v.opens[1] <= 0;
      if (v.comes[1]) came ??= { at: after(), sees: rng() < hand.sees }; else if (!v.men.some((x) => x.slot > 1 && x.does === 'heave')) came = null;
      if (opens) open ??= { at: after(), sees: rng() < hand.sees, done: false }; else open = null;
      const want = me.does === 'slide' ? me.t > hand.slow : came !== null && came.sees && t >= came.at;
      if (want !== down) m.input(0, press(down = want));
      if (open && open.sees && !open.done && t >= open.at && !me.tired) { open.done = true; m.input(0, pull(ON_THE_WAY)); }
    }
    events.push(...m.step(1 / FPS));
  }
  return { m, events, sec: t };
}
