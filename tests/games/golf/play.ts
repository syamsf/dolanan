import type { BladeInput, GameConfig, GameEvent, PlayerInput } from '../../../src/core/game.ts';
import { createRng } from '../../../src/core/rng.ts';
import { v3 } from '../../../src/core/vec.ts';
import { HolesMatch } from '../../../src/games/golf/holes.ts';
import type { GolfView, Links } from '../../../src/games/golf/links.ts';
import { PinsMatch } from '../../../src/games/golf/pins.ts';
import { HAND } from '../../../src/games/golf/rules.ts';

export const pins = (o: Partial<GameConfig> = {}): GameConfig => ({ mode: 'doubles', length: 5, controllers: { 0: 'human', 1: 'ai', 2: 'ai', 3: 'ai' }, difficulty: 'normal', seed: 1, ...o });
export const holes = (o: Partial<GameConfig> = {}): GameConfig => ({ mode: 'singles', length: 3, controllers: { 0: 'human', 2: 'ai' }, difficulty: 'normal', seed: 1, special: true, ...o });
export const matchOf = (c: GameConfig): Links => (c.special ? new HolesMatch(c) : new PinsMatch(c));
export const see = (m: Links): GolfView => m.view.scene as GolfView;
export const push: PlayerInput = { kind: 'stab', strength: 0.6, ageSec: 0 };
/** The button that is held to swing, and the thumb, so many widths of the pad from where it began. */
export const [holds, lets]: readonly PlayerInput[] = [{ kind: 'choose', what: 'swing:down' }, { kind: 'choose', what: 'swing:up' }] as const satisfies readonly PlayerInput[];
export const slid = (x: number): PlayerInput => ({ kind: 'pad', x, y: 0 });
export const FPS = 60;
/** The phone, tipped back by so much from pointing at the screen (`down`: from the ground, to the right), rad; `speed`: deg/s; `round`: how it is turned about the upright, rad/s, + to the left. */
export function blade(back: number, speed: number, o: { down?: boolean; round?: number; aside?: number } = {}): BladeInput {
  const { aside = 0 } = o;
  const way = o.down ? v3(Math.sin(back), -Math.cos(back) * Math.cos(aside), Math.sin(aside) * Math.cos(back)) : v3(Math.sin(aside) * Math.cos(back), Math.sin(back), -Math.cos(back) * Math.cos(aside));
  return { kind: 'blade', way, spin: v3(0, o.round ?? 0, 0), speed, sweep: null, aimed: true, ageSec: 0 };
}
/** How far the phone goes back for so much of the bar, 0..1. */
export const backFor = (k: number): number => HAND.begins + k * (HAND.full - HAND.begins);

/** One swing with the phone, picture by picture: back to `k` of the bar in `sec`, a moment there, and through. */
export function* swing(k: number, o: { down?: boolean; sec?: number; aside?: number } = {}): Generator<PlayerInput> {
  yield holds!;
  const top = backFor(k);
  const n = Math.round((o.sec ?? 0.6) * FPS);
  for (let i = 0; i < 24; i++) yield blade(0, 5, o.down ? { down: true } : {});
  for (let i = 1; i <= n; i++) yield blade(top * Math.sin((i / n) * (Math.PI / 2)), i === n ? 20 : 150, o.down ? { down: true } : {});
  for (let i = 0; i < 4; i++) yield blade(top, 15, o.down ? { down: true } : {});
  for (let i = 1; i <= 8; i++) yield blade(top * (1 - i / 7), 520, { ...(o.down ? { down: true } : {}), aside: (o.aside ?? 0) * (i / 8) });
  yield lets!;
}

/** A pretend person with a phone: they look at the line on the bar and the wind, `off`: how unsteady, against 1. */
export function play(cfg: GameConfig, o: { off: number; wind: number }): { m: Links; events: GameEvent[]; sec: number } {
  const m = matchOf(cfg);
  const rng = createRng(cfg.seed * 17 + 9);
  const r = (): number => rng() + rng() - 1;
  const events: GameEvent[] = [];
  let [t, now, aimed] = [0, null as Generator<PlayerInput> | null, ''];
  for (; t < 1200 && m.view.winner === null; t += 1 / FPS) {
    const v = see(m);
    const me = v.golfers[0]!;
    const key = `${v.course} ${v.round} ${me.strokes} ${v.who}`;
    if (me.person && me.aims) {
      if (aimed !== key && v.since > 1) {
        aimed = key;
        // Against the wind by eye, and as hard as the line says, more or less.
        const [s, c] = [Math.sin(me.turn), -Math.cos(me.turn)];
        const [across, along] = [v.wind.x * -c + v.wind.z * s, v.wind.x * s + v.wind.z * c];
        const long = me.club === 'putter' ? 0 : o.wind;
        (m as unknown as { ones: { turn: number }[] }).ones[0]!.turn += -across * 0.017 * long + r() * o.off * (me.club === 'putter' ? 0.03 : 0.05);
        now = swing(Math.min(1, ((me.need * (1 - along * 0.018 * long)) / me.most) * (1 + r() * o.off * 0.12)));
      }
      const i = aimed === key ? now?.next() : undefined;
      if (i && !i.done) m.input(0, i.value);
      else { now = null; m.input(0, blade(0, 5)); }
    }
    events.push(...m.step(1 / FPS));
  }
  return { m, events, sec: t };
}
