import type { GameView, StrikeFacts } from './game.ts';
import { round, Tally } from './tally.ts';
import { LIMITS, type StrikeRow } from '../shared/matchData.ts';

/** Turns the strikes of a match into rows, a round at a time: in a quick fight they come faster than they are stored one by one. */
export class StrikeRecorder extends Tally {
  private no = 0;
  private rows: StrikeRow[] = [];

  frame(view: GameView, dt: number, frameMs: number, isHuman: (slot: number) => boolean): null {
    this.tick(view, dt, frameMs, isHuman);
    return null; // a round is told by its own event
  }

  struck({ slot, ai, round: of, clock, stab, line, strength, guard, came, push, edge, wild, full, timely, ageSec }: StrikeFacts): void {
    if (!ai) this.delayed(slot, ageSec);
    const off = Math.abs(line - (guard ?? 0)) % 180;
    this.rows.push({
      no: ++this.no, slot, by_ai: ai, round: of, at_s: round(this.clock, 1), clock_s: round(clock, 2), kind: stab ? 'stab' : 'cut',
      line_deg: stab ? null : round(line, 0), guard_deg: guard === null ? null : round(guard, 0), across_deg: stab || guard === null ? null : round(Math.min(off, 180 - off), 0),
      came, strength: round(strength, 2), push_m: round(push, 2), edge_m: round(edge, 2), wild, delay_ms: round(ageSec * 1000, 0), full_sword: full, timely,
    });
  }

  /** The strikes since the last time, in as many pieces as they take. */
  take(): { strikes: StrikeRow[] }[] {
    const out: { strikes: StrikeRow[] }[] = [];
    for (let i = 0; i < this.rows.length; i += LIMITS.strikes) out.push({ strikes: this.rows.slice(i, i + LIMITS.strikes) });
    this.rows = [];
    return out;
  }
}
