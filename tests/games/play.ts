import type { GameConfig, GameEvent, GameRules, PlayerInput } from '../../src/core/game.ts';
import { MatchRecorder } from '../../src/core/recorder.ts';
import { createRng } from '../../src/core/rng.ts';
import type { PointRecord } from '../../src/shared/matchData.ts';

const DT = 1 / 60;

/**
 * A whole match with a person in slot 0 who swings with a spread of timing errors, skips some balls, and
 * waves about in between. Their swings arrive 40 ms after they are made.
 */
export function play(game: GameRules, seed: number, log = true, mode: 'singles' | 'doubles' = 'singles', phoneId = 'phone-1', habit: { skips: number; spread: number; delay: () => number } = { skips: 0.12, spread: 0.35, delay: () => 0.04 }) {
  const controllers: GameConfig['controllers'] = mode === 'singles' ? { 0: 'human', 2: 'ai' } : { 0: 'human', 1: 'ai', 2: 'ai', 3: 'ai' };
  const cfg: GameConfig = { mode, length: game.lengths[game.id === 'tennis' ? 2 : 0]!.value, controllers, difficulty: 'normal', seed };
  const rec = new MatchRecorder({
    game: game.id, mode, length: cfg.length, difficulty: 'normal', seed, rules: game.tuning?.('normal') ?? null, screenDelayMs: 0,
    players: Object.keys(controllers).map(Number).map((slot) => ({ slot, kind: slot === 0 ? 'phone' as const : 'ai' as const, phoneId: slot === 0 ? phoneId : null, name: `P${slot}`, aim: null })),
  });
  const m = game.createMatch(log ? { ...cfg, log: rec } : cfg);
  const rng = createRng(seed + 1);
  const events: GameEvent[] = [];
  const records: PointRecord[] = [];
  const swing = (power: number, drop = false, ageSec = 0.04): PlayerInput => ({ kind: 'swing', ageSec, power, side: 'auto', tip: 10, point: 5, ...(drop ? { drop: true } : {}) });
  let due: number | null = null; // match time the next swing arrives
  let late = 0; // how long after it was made
  let ball = '';
  let t = 0;
  for (; t < 1500 && m.view.winner === null; t += DT) {
    const v = m.view;
    if (v.serveWaitSlot === 0 && rng() < 0.02) m.input(0, game.serve === 'toss' ? { kind: 'serveReady', ageSec: 0 } : swing(0.3 + rng() * 0.6));
    const c = v.contact;
    if (c?.slot === 0) {
      const key = `${c.pos.x},${c.pos.y},${c.pos.z}`;
      if (key !== ball) {
        ball = key;
        late = habit.delay();
        due = rng() < habit.skips ? null : t + c.inSec + late + (rng() - 0.5) * habit.spread;
      }
    }
    if (due !== null && t >= due) {
      due = null;
      m.input(0, swing(0.4 + rng() * 0.6, rng() < 0.2, late));
    } else if (rng() < 0.004) m.input(0, swing(0.5));
    events.push(...m.step(DT));
    const r = rec.frame(m.view, DT, 17, (s) => controllers[s] === 'human');
    if (r) records.push(r);
  }
  return { events, records, head: rec.head(), view: m.view };
}
