import type { ActFacts, GameView, RunFacts } from './game.ts';
import { round, Tally } from './tally.ts';
import { LIMITS, type ActRow, type MatchHead, type RunRow } from '../shared/matchData.ts';

/** Turns the shots and the things of a match at a table into rows, a round at a time, and keeps how each run stands. */
export class ActRecorder extends Tally {
  private no = 0;
  private rows: ActRow[] = [];
  private readonly runs = new Map<number, RunRow>();

  frame(view: GameView, dt: number, frameMs: number, isHuman: (slot: number) => boolean): null {
    this.tick(view, dt, frameMs, isHuman);
    return null; // a round is told by its own event
  }

  acted({ slot, ai, round: of, load, night, what, target, live, sort, good, seen, lost, lit, left, points, how, took }: ActFacts): void {
    if (this.no >= LIMITS.allStrikes) return; // a run without end: the server takes no more of them
    this.rows.push({
      no: ++this.no, slot, by_ai: ai, round: of, load, at_s: round(this.clock, 1), night, what, target, live, sort, good_pct: good === null ? null : round(good * 100, 0),
      seen, lost, lit, left_in: left, points, how, took_s: took === null ? null : round(took, 1),
    });
  }

  ran({ charms, masks, bought, ...r }: RunFacts): void {
    this.runs.set(r.slot, { ...r, charms: [...charms], masks: masks && [...masks], bought: [...bought] });
  }

  /** The shots and things since the last time, in as many pieces as they take. */
  take(): { acts: ActRow[] }[] {
    const out: { acts: ActRow[] }[] = [];
    for (let i = 0; i < this.rows.length; i += LIMITS.strikes) out.push({ acts: this.rows.slice(i, i + LIMITS.strikes) });
    this.rows = [];
    return out;
  }

  override head(): MatchHead { return { ...super.head(), ...(this.runs.size > 0 ? { runs: [...this.runs.values()] } : {}) }; }
}
