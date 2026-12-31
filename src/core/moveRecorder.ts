import { LIMITS, type MoveRow } from '../shared/matchData.ts';
import type { GameView, MoveFacts } from './game.ts';
import { round, Tally, teamOf } from './tally.ts';

/** Turns the moves of a match into rows, and lets go of them once the point, or whatever a sport has instead, is over: then it is known who won it. */
export class MoveRecorder extends Tally {
  private no = 0;
  private part = 1;
  private rows: MoveRow[] = [];

  frame(view: GameView, dt: number, frameMs: number, isHuman: (slot: number) => boolean): null {
    this.tick(view, dt, frameMs, isHuman);
    return null; // a point is told by its own event
  }

  moved({ slot, ai, what, came, faced, asked, way, late, strength, age, part, more }: MoveFacts): void {
    if (!ai && age !== undefined) this.delayed(slot, age);
    if (this.no >= LIMITS.allStrikes) return;
    const facts = Object.entries(more ?? {}).flatMap(([k, v]) => (v === null || v === undefined || !Number.isFinite(v) ? [] : [[k, round(v, 3)] as const]));
    this.rows.push({
      no: ++this.no, slot, by_ai: ai, part: part ?? this.part, at_s: round(this.clock, 2), faced: faced ?? null, asked: asked ?? null, way: way ?? null, what, came,
      timing_ms: late === undefined ? null : round(late * 1000, 0), strength: strength === undefined ? null : round(strength, 2), won: null,
      delay_ms: age === undefined ? null : round(age * 1000, 0), more: facts.length > 0 ? Object.fromEntries(facts) : null,
    });
  }

  /** The moves since the last time, in as many pieces as they take. `team`: who won the point that they were for. */
  take(team: 0 | 1 | null = null): { moves: MoveRow[] }[] {
    if (team !== null) for (const r of this.rows) r.won = teamOf(r.slot) === team;
    if (this.rows.length > 0) this.part++;
    const out: { moves: MoveRow[] }[] = [];
    for (let i = 0; i < this.rows.length; i += LIMITS.strikes) out.push({ moves: this.rows.slice(i, i + LIMITS.strikes) });
    this.rows = [];
    return out;
  }
}
