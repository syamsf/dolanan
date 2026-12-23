import type { Difficulty, GameRules, GameView } from '../src/core/game.ts';
import type { MatchLog } from '../src/core/matchlog.ts';

const STEP = 1 / 120;
const PHONE_DELAY = 0.06;
const REACTION = { mean: 0.5, spread: 0.06 };
const LONGEST = 900; // s; a match this long is given up

export interface SimMatch {
  game: GameRules;
  length: number;
  difficulty: Difficulty;
  /** One player for both players of their side (solo 2v2). */
  pair: boolean;
  /** Spread of the player's timing error, s. */
  error: number;
  /** Share of their swings with the drop button held. */
  drops: number;
  seed: number;
  log?: MatchLog;
}
export interface SimResult { view: GameView; hits: number; points: [number, number]; kinds: Record<string, number> }

interface Swing { at: number; power: number; drop: boolean }

/**
 * A match between the AI and a simulated player: it reaches the ball as the game allows, needs about 0.5 s to
 * react to a shot, swings at a random power, misses the ideal moment by a random time, and its swings arrive
 * 0.06 s late, as from a phone. It does not aim, so it is a yardstick, not a real opponent. Null if it never ended.
 */
export function simulateMatch(s: SimMatch): SimResult | null {
  let state = s.seed * 7919;
  const random = (): number => (state = (state * 16807) % 2147483647) / 2147483647;
  const around = (mean: number, spread: number): number => mean + spread * (random() + random() + random() + random() - 2) * 1.73;
  const swing = (at: number): Swing => ({ at, power: 0.3 + 0.7 * random(), drop: s.drops > 0 && random() < s.drops });
  const mine = (slot: number | null | undefined): slot is number => slot === 0 || (s.pair && slot === 1);

  const m = s.game.createMatch({
    mode: s.pair ? 'doubles' : 'singles', pair: s.pair, length: s.length, difficulty: s.difficulty, seed: s.seed, log: s.log,
    controllers: s.pair ? { 0: 'human', 1: 'human', 2: 'ai', 3: 'ai' } : { 0: 'human', 2: 'ai' },
  });
  const out: SimResult = { view: m.view, hits: 0, points: [0, 0], kinds: {} };
  let plan: Swing | null = null;
  let slot = 0;
  let tossAt: number | null = null;
  for (let t = 0; out.view.winner === null && t < LONGEST; t += STEP) {
    const { serveWaitSlot, contact } = out.view;
    if (mine(serveWaitSlot)) {
      slot = serveWaitSlot;
      if (s.game.serve === 'swing') plan ??= swing(t + 0.6);
      else {
        tossAt ??= t + 0.6;
        if (t >= tossAt) {
          m.input(slot, { kind: 'serveReady', ageSec: 0 });
          tossAt = plan = null;
        }
      }
    } else if (out.view.phase === 'toss' && !plan && mine(contact?.slot) && !contact!.swung) {
      plan = swing(t + STEP + Math.max(0, around(contact!.inSec, s.error)));
    }
    if (plan && t >= plan.at + PHONE_DELAY) {
      m.input(slot, { kind: 'swing', ageSec: PHONE_DELAY, power: plan.power, side: s.game.serve === 'swing' ? 'fore' : 'auto', drop: plan.drop });
      plan = null;
    }
    const events = m.step(STEP);
    out.view = m.view;
    for (const e of events) {
      if (e.type === 'point') {
        plan = null;
        out.points[e.team]++;
      }
      if (e.type !== 'hit') continue;
      out.hits++;
      const kind = `${e.slot < 2 ? 'player' : 'ai'} ${e.kind ?? 'plain'}`;
      out.kinds[kind] = (out.kinds[kind] ?? 0) + 1;
      const next = out.view.contact;
      if (e.slot < 2 || !mine(next?.slot)) continue;
      slot = next!.slot;
      plan = swing(t + STEP + Math.max(around(next!.inSec, s.error), around(REACTION.mean, REACTION.spread)));
    }
  }
  return out.view.winner === null ? null : out;
}
