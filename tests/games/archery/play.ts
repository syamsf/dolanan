import { ArrowRecorder } from '../../../src/core/arrowRecorder.ts';
import type { GameConfig, GameEvent } from '../../../src/core/game.ts';
import { rightAim } from '../../../src/games/archery/ai.ts';
import { balloonAt, course, type Kind } from '../../../src/games/archery/course.ts';
import type { Aim } from '../../../src/games/archery/flight.ts';
import { archeryRules } from '../../../src/games/archery/index.ts';
import { ArcheryMatch, type ArcheryView } from '../../../src/games/archery/match.ts';
import type { ArrowRow } from '../../../src/shared/matchData.ts';

const DT = 1 / 60;

/** The first seed, from `after` on, whose targets are of these kinds; an empty one may be any. */
export function seedOf(kinds: readonly (Kind | '')[], after = 1): number {
  for (let seed = after; ; seed++) if (course(seed, 4).every((t, i) => !kinds[i] || t.kind === kinds[i])) return seed;
}
/** Nothing but the usual target, which slides at 30 m. */
export const PLAIN = seedOf(['still', 'still', 'slide']);

/** The shot for the most points that are left there, for an arrow that leaves now. */
export function bestShot(v: Pick<ArcheryView, 'spec' | 'wind' | 'clock' | 'popped'>): Aim & { pull: number } {
  const { spec, wind, clock, popped } = v;
  const pull = spec.kind === 'hedge' ? 0.47 : 1;
  if (!spec.balloons) return { pull, ...rightAim(spec, wind, clock, pull) };
  const [i] = [0, 1, 2, 3, 4].filter((b) => !popped.includes(b)).sort((a, b) => spec.balloons![b]!.points - spec.balloons![a]!.points);
  return { pull, ...rightAim(spec, wind, clock, pull, (sec) => balloonAt(spec, i!, clock + sec, wind)) };
}

/** A game shot with a phone, by the one in slot 0 against the computer or by everyone in `slots`; `off`: how far beside the middle each arrow is aimed, degrees. */
export function playArchery(o: { seed: number; slots?: number[]; length?: number; record?: boolean; off?: (n: number) => { yaw: number; pitch: number }; sec?: number; phones?: string[] }) {
  const slots = o.slots ?? [0, 2];
  const friends = o.slots !== undefined;
  const length = o.length ?? 3;
  const human = (s: number): boolean => friends || s === 0;
  const cfg: GameConfig = {
    mode: friends ? 'doubles' : 'singles', ...(friends ? { slots } : {}), length, difficulty: 'normal', seed: o.seed,
    controllers: Object.fromEntries(slots.map((s) => [s, human(s) ? 'human' : 'ai'])),
  };
  const rec = new ArrowRecorder({
    game: 'archery', mode: friends ? 'friends' : 'solo', length, difficulty: 'normal', seed: o.seed, rules: archeryRules.tuning!('normal'), screenDelayMs: 0, each: true,
    players: slots.map((slot, i) => ({ slot, kind: human(slot) ? 'phone' as const : 'ai' as const, phoneId: human(slot) ? (o.phones?.[i] ?? `phone-${slot}`) : null, name: `P${slot}`, aim: null })),
  });
  const m = new ArcheryMatch(cfg);
  const events: GameEvent[] = [];
  const arrows: ArrowRow[] = [];
  let n = 0;
  for (let t = 0; t < (o.sec ?? 600) && m.view.winner === null; t += DT) {
    const up = m.view.serveWaitSlot;
    const v = m.view.scene as ArcheryView;
    if (up !== null && human(up) && v.t > 0.3) {
      const aim = bestShot(v);
      const off = o.off?.(n++) ?? { yaw: 0, pitch: 0 };
      m.input(up, { kind: 'loose', pull: aim.pull, yaw: aim.yaw + off.yaw, pitch: aim.pitch + off.pitch, phone: { hold: 'upright', shake: 0.12, jerk: 0.2, sec: 4.5, ageSec: 0.04 } });
    }
    const now = m.step(DT);
    events.push(...now);
    if (o.record === false) continue;
    rec.frame(m.view, DT, 17, human);
    for (const e of now) if (e.type === 'arrow') arrows.push(rec.shot(e.arrow).arrow);
  }
  return { events, arrows, head: rec.head(), view: m.view, scene: m.view.scene as ArcheryView };
}
