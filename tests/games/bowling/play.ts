import type { GameConfig, GameEvent } from '../../../src/core/game.ts';
import { ThrowRecorder } from '../../../src/core/throwRecorder.ts';
import { bowlingRules } from '../../../src/games/bowling/index.ts';
import { BowlingMatch } from '../../../src/games/bowling/match.ts';
import { SPECIAL, type ThrowRow } from '../../../src/shared/matchData.ts';

const DT = 1 / 60;

/** A game of three frames, thrown with a phone: in slot 0 against the computer, or by everyone in `slots`. */
export function playBowling(o: { seed: number; slots?: number[]; record?: boolean; gutters?: boolean; sec?: number; phones?: string[]; special?: boolean }) {
  const slots = o.slots ?? [0, 2];
  const friends = o.slots !== undefined;
  const human = (s: number): boolean => friends || s === 0;
  const cfg: GameConfig = {
    mode: friends ? 'doubles' : 'singles', ...(friends ? { slots } : {}), length: 3, difficulty: 'normal', seed: o.seed,
    ...(o.special ? { special: true } : {}),
    controllers: Object.fromEntries(slots.map((s) => [s, human(s) ? 'human' : 'ai'])),
  };
  const rec = new ThrowRecorder({
    game: 'bowling', mode: `${friends ? 'friends' : 'solo'}${o.special ? SPECIAL : ''}`, length: 3, difficulty: 'normal', seed: o.seed, rules: bowlingRules.tuning!('normal'), screenDelayMs: 0, each: true,
    players: slots.map((slot, i) => ({ slot, kind: human(slot) ? 'phone' as const : 'ai' as const, phoneId: human(slot) ? (o.phones?.[i] ?? `phone-${slot}`) : null, name: `P${slot}`, aim: null })),
  });
  const m = new BowlingMatch(cfg);
  const events: GameEvent[] = [];
  const throws: ThrowRow[] = [];
  let n = 0;
  for (let t = 0; t < (o.sec ?? 600) && m.view.winner === null; t += DT) {
    const up = m.view.serveWaitSlot;
    if (up !== null && human(up)) {
      const { aim } = m.view.scene as { aim: { x: number; angle: number } };
      if (o.gutters && (aim.x < 0.4 || aim.angle < 0.05)) m.input(up, { kind: 'aim', move: 1, turn: 1 });
      else m.input(up, { kind: 'release', dps: 525, twist: o.gutters || n++ % 2 ? 0 : 60, dir: 100, ageSec: 0.04 });
    }
    const now = m.step(DT);
    events.push(...now);
    if (o.record === false) continue;
    rec.frame(m.view, DT, 17, human);
    for (const e of now) if (e.type === 'thrown') throws.push(rec.thrown(e.throw).throw);
  }
  const { view } = m;
  m.dispose();
  return { events, throws, head: rec.head(), view };
}
