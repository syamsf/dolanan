import type { Difficulty, GameRules, GameView } from '../src/core/game.ts';
import type { MatchLog } from '../src/core/matchlog.ts';

const STEP = 1 / 120;
const PHONE_DELAY = 0.06;
const LONGEST = 900; // s; a match this long is given up

/** Who the simulated player is. Times in s. */
export interface SimPlayer {
  /** Timing of a swing with time to spare: how late on average, and how much it varies. */
  late: number;
  error: number;
  /** From the rival's hit to the swing when there is no time to spare, and after a smash the game warned of. */
  reaction: { mean: number; warned: number; spread: number };
  /** Share of the shots they never swing at. */
  skips: number;
  power: [number, number];
}
/** Quick and steady: what the AI levels were first measured with. */
export const steady = (error: number): SimPlayer => ({ late: 0, error, reaction: { mean: 0.5, warned: 0.5, spread: 0.06 }, skips: 0, power: [0.3, 1] });
/**
 * As people play in the stored matches (badminton, up to 2026-12-24): they return about 25% of the shots with less than 0.5 s to
 * react, 49 to 56% with up to 0.8 s, 79% with up to 1.2 s and 90% with more.
 */
export const USUAL: SimPlayer = { late: 0.06, error: 0.13, reaction: { mean: 0.83, warned: 0.63, spread: 0.16 }, skips: 0.03, power: [0.6, 1] };

export interface SimMatch {
  game: GameRules;
  length: number;
  difficulty: Difficulty;
  /** One player for both players of their side (solo 2v2). */
  pair: boolean;
  player: SimPlayer;
  /** Share of their swings with the drop button held. */
  drops: number;
  seed: number;
  /** How late their screen shows the picture, s, and what the setting for it says. */
  screen?: { delay: number; set: number };
  log?: MatchLog;
  /** The sport's other way to play it. */
  special?: boolean;
  /** ... whose items this player uses at once, or saves for a mix; 'none' leaves them; an item for every hit of both sides, to see what it is worth. */
  uses?: 'once' | 'mix' | 'none';
}
export interface SimResult { view: GameView; hits: number; points: [number, number]; kinds: Record<string, number> }

interface Swing { at: number; power: number; drop: boolean }

/**
 * A match between the AI and a simulated player: it reaches the ball as the game allows, needs time to
 * react to a shot, swings at a random power, misses the ideal moment by a random time, and its swings arrive
 * 0.06 s late, as from a phone. It does not aim, so it is a yardstick, not a real opponent. Null if it never ended.
 */
export function simulateMatch(s: SimMatch): SimResult | null {
  const who = s.player;
  const seen = s.screen?.delay ?? 0;
  let state = s.seed * 7919;
  const random = (): number => (state = (state * 16807) % 2147483647) / 2147483647;
  const around = (mean: number, spread: number): number => mean + spread * (random() + random() + random() + random() - 2) * 1.73;
  const swing = (at: number): Swing => ({ at, power: who.power[0] + (who.power[1] - who.power[0]) * random(), drop: s.drops > 0 && random() < s.drops });
  const mine = (slot: number | null | undefined): slot is number => slot === 0 || (s.pair && slot === 1);

  const m = s.game.createMatch({
    mode: s.pair ? 'doubles' : 'singles', pair: s.pair, length: s.length, difficulty: s.difficulty, seed: s.seed, screenDelay: s.screen?.set, log: s.log, ...(s.special ? { special: true } : {}),
    controllers: s.pair ? { 0: 'human', 1: 'human', 2: 'ai', 3: 'ai' } : { 0: 'human', 2: 'ai' },
  });
  const out: SimResult = { view: m.view, hits: 0, points: [0, 0], kinds: {} };
  let plan: Swing | null = null;
  let slot = 0;
  let tossAt: number | null = null;
  let warned = false;
  /** With no ring to go by people are less sure of the moment: a guess, until real matches tell. */
  const blind = (c: GameView['contact']): number => (c?.hidden ? who.error * 0.6 : 0);
  for (let t = 0; out.view.winner === null && t < LONGEST; t += STEP) {
    const { serveWaitSlot, contact } = out.view;
    const mineHeld = out.view.hudScore.items?.[0];
    if (mineHeld && !mineHeld.set && s.uses !== 'none' && mineHeld.held.length >= (s.uses === 'mix' ? 2 : 1)) m.input(0, { kind: 'use' });
    if (mineHeld && mineHeld.power >= 100 && !mineHeld.great && s.uses !== 'none') m.input(0, { kind: 'power' });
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
      plan = swing(t + STEP + seen + Math.max(0, around(contact!.inSec + who.late, who.error)));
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
      if (who.skips > 0 && random() < who.skips) continue;
      const { mean, warned: quick, spread } = who.reaction;
      plan = swing(t + STEP + seen + Math.max(around(next!.inSec + who.late, who.error + blind(next)), around(warned ? quick : mean, spread)));
    }
    warned = out.view.threat !== null;
  }
  return out.view.winner === null ? null : out;
}
