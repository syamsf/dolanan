import type { AimProfile } from './aim.ts';
import type { GameView } from './game.ts';
import type { Felt, MatchHead } from '../shared/matchData.ts';
import type { LineWay } from '../shared/protocol.ts';

export interface RecordedPlayer { slot: number; kind: 'phone' | 'keyboard' | 'ai'; phoneId: string | null; name: string; aim: AimProfile | null }
export interface RecordedMatch {
  game: string; mode: string; length: number; difficulty: string; seed: number; rules: unknown; screenDelayMs: number; players: RecordedPlayer[];
  /** Everyone plays for themselves: each is a team of one, with their slot as its number. */
  each?: boolean;
}

interface PlayerTally { delays: number[]; late: number[]; disconnects: number; aiSec: number; felt: Felt | null; ways: Map<LineWay | 'server', number> }

export const round = (v: number, digits = 3): number => Number(v.toFixed(digits)) + 0; // + 0: never -0
export const teamOf = (slot: number): 0 | 1 => (slot < 2 ? 0 : 1);
/** The value `share` of the way through `v` in order, or null for none. */
function quantile(v: readonly number[], share: number): number | null {
  if (v.length === 0) return null;
  return [...v].sort((a, b) => a - b)[Math.floor(share * (v.length - 1))]!;
}
/** Frame times are counted by whole ms up to this. */
const FRAME_MAX = 250;

/** What is kept about any match as a whole, and about its players. */
export class Tally {
  protected clock = 0;
  private pausedSec = 0;
  private readonly frames = new Array<number>(FRAME_MAX + 1).fill(0);
  private readonly began = performance.now();
  private readonly tallies = new Map<number, PlayerTally>();
  private readonly owns: number[] = [];
  private score = '';
  private over = false;
  private winner: number | null = null;
  private totals: ReadonlyMap<number, number> | undefined;

  constructor(private readonly m: RecordedMatch) {
    for (const p of m.players) this.tallies.set(p.slot, { delays: [], late: [], disconnects: 0, aiSec: 0, felt: null, ways: new Map() });
  }

  /** Once a frame, after the match has stepped `dt` s; `frameMs` is how long the frame really took. */
  protected tick(view: GameView, dt: number, frameMs: number, isHuman: (slot: number) => boolean): void {
    this.frames[Math.min(FRAME_MAX, Math.max(0, Math.round(frameMs)))]!++;
    this.clock += dt;
    if (view.paused) this.pausedSec += dt;
    for (const p of this.m.players) if (p.kind !== 'ai' && !isHuman(p.slot)) this.tallies.get(p.slot)!.aiSec += dt;
    this.score = view.resultLabel;
    this.over = view.winner !== null;
    this.winner = view.winners ? (view.winners.length === 1 ? view.winners[0]! : null) : view.winner;
    this.totals = view.totals;
  }

  /** What a player did arrived this much later. */
  protected delayed(slot: number, sec: number): void {
    this.tallies.get(slot)?.delays.push(sec * 1000);
  }

  /** Now and then, for someone at another screen: how late they see the match, ms. */
  seenLate(slot: number, ms: number): void {
    this.tallies.get(slot)?.late.push(ms);
  }

  /** Once a second: how long this computer's own way to the server and back took, ms. */
  own(ms: number): void { this.owns.push(ms); }

  /** Once a second: by which way their phone comes now. */
  went(slot: number, way: LineWay | 'server'): void {
    const ways = this.tallies.get(slot)?.ways;
    ways?.set(way, (ways.get(way) ?? 0) + 1);
  }

  left(slot: number): void {
    const t = this.tallies.get(slot);
    if (t) t.disconnects++;
  }

  felt(slot: number, answer: Felt): void {
    const t = this.tallies.get(slot);
    if (t) t.felt = answer;
  }

  /** How long ago the match began, s. */
  age(): number {
    return round((performance.now() - this.began) / 1000, 1);
  }

  /** The match as it stands. */
  head(): MatchHead {
    const { game, mode, length, difficulty, seed, rules, screenDelayMs, players, each } = this.m;
    const whole = (d: number | null): number | null => (d === null ? null : round(d, 0));
    return {
      ended: this.over ? 'finished' : 'cut', seconds: round(this.clock, 1),
      game, mode, length, difficulty, seed, rules, score: this.score, winner: this.winner,
      paused_s: round(this.pausedSec, 1), fps_median: this.fps(0.5), fps_low: this.fps(0.95), screen_delay_ms: screenDelayMs,
      online: [...this.tallies.values()].some((t) => t.late.length > 0),
      host_ms_median: whole(quantile(this.owns, 0.5)), host_ms_high: whole(quantile(this.owns, 0.9)),
      players: players.map((p) => {
        const t = this.tallies.get(p.slot)!;
        return {
          slot: p.slot, team: each ? p.slot : teamOf(p.slot), kind: p.kind, phone_id: p.phoneId, name: p.name, aim: p.aim,
          delay_ms_median: whole(quantile(t.delays, 0.5)), delay_ms_high: whole(quantile(t.delays, 0.95)), disconnects: t.disconnects, ai_took_over_s: round(t.aiSec, 1), felt: t.felt,
          total: this.totals?.get(p.slot) ?? null, seen_late_ms: whole(quantile(t.late, 0.5)),
          line: [...t.ways].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null,
        };
      }),
    };
  }

  /** Frames a second at the frame time that `share` of the frames stay under. */
  private fps(share: number): number | null {
    const n = this.frames.reduce((a, b) => a + b, 0);
    let seen = 0;
    for (let i = 0; i <= FRAME_MAX; i++) {
      seen += this.frames[i]!;
      if (n > 0 && seen >= share * n) return round(1000 / Math.max(i, 1), 0);
    }
    return null;
  }
}
