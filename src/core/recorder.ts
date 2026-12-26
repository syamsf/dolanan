import type { GameView } from './game.ts';
import type { MatchLog, SwingFacts } from './matchlog.ts';
import { round, Tally, teamOf } from './tally.ts';
import { LIMITS, type PointRecord, type ShotRow } from '../shared/matchData.ts';

const ms = (sec: number): number => round(sec * 1000, 0);
/** Swings at nothing kept for one point. */
const MAX_STRAYS = 100;

const NO_SWING = { timing_ms: null, power: null, side: null, tip_deg: null, point_deg: null, drop_button: false, delay_ms: null, head_deg: null, way_deg: null, steer: null };

/** Turns what a match reports into rows, one point at a time. */
export class MatchRecorder extends Tally implements MatchLog {
  private rows: ShotRow[] = [];
  /** The chance to hit now open, and which flight it belongs to. */
  private open: { row: ShotRow; flight: number; counted: boolean } | null = null;
  private flight = 0;
  private last: ShotRow | null = null;
  private readonly serveSwing = new Map<number, SwingFacts>();
  private serveAt = 0;
  private hits = 0;
  private strays = 0;
  private pointNo = 0;
  private ended: { team: 0 | 1; reason: string; at: number } | null = null;
  private warnedSlot: number | null = null;

  // --- what the match says --------------------------------------------------

  faced(f: Parameters<MatchLog['faced']>[0]): void {
    const same = this.open?.flight === this.flight ? this.open : null;
    if (same) this.rows.splice(this.rows.indexOf(same.row), 1); // the net cord moved the contact
    else this.close();
    const row = this.add(f.slot, f.ai, f.at);
    if (same?.row.slot === f.slot) {
      // Swings so far came before the ball's new arrival, also one that had counted.
      const { early_swings, warned, timing_ms, power, side, tip_deg, point_deg, drop_button, delay_ms, head_deg, way_deg, steer } = same.row;
      Object.assign(row, { early_swings: early_swings + (same.counted ? 1 : 0), warned, timing_ms, power, side, tip_deg, point_deg, drop_button, delay_ms, head_deg, way_deg, steer });
    }
    row.faced = this.last?.shot ?? null;
    row.faced_kind = this.last?.kind ?? null;
    row.time_s = round(f.at - f.since);
    row.run_m = round(f.run, 2);
    row.height_m = round(f.height, 2);
    this.open = { row, flight: this.flight, counted: false };
  }

  planned(p: Parameters<MatchLog['planned']>[0]): void {
    if (this.open?.row.slot !== p.slot) return;
    Object.assign(this.open.row, { by_ai: true, ...NO_SWING }); // a swing of the person it stands in for is not its own
    this.open.row.ai = { timing_ms: ms(p.timing), shot: p.shot, fooled: p.fooled };
  }

  swung(slot: number, how: Parameters<MatchLog['swung']>[1], timing: number | null, s: SwingFacts, now: number): void {
    if (how !== 'extra') this.delayed(slot, s.ageSec);
    if (how === 'serve') {
      this.serveSwing.set(slot, s);
      return;
    }
    if (how === 'stray') {
      if (this.strays++ >= MAX_STRAYS) return;
      const row = this.add(slot, false, now - s.ageSec);
      row.outcome = 'stray';
      describe(row, s, null);
      return;
    }
    // The chance stays open after the point until the next serve, for a swing still on its way. With none open they
    // swung at a ball that never got to them.
    if (this.open?.row.slot !== slot) return;
    const { row } = this.open;
    row.by_ai = false;
    if (how === 'extra' || row.outcome !== 'none') {
      row.extra_swings++;
      return;
    }
    if (how === 'early') {
      row.early_swings++;
      describe(row, s, timing); // the last one: nearest to the ball
      return;
    }
    describe(row, s, timing);
    if (how === 'counted') {
      this.open.counted = true;
    } else row.outcome = how;
  }

  struck(h: Parameters<MatchLog['struck']>[0]): void {
    if (this.last && this.last.landed === null) this.last.landed = 'returned';
    let row = this.open?.row.slot === h.slot && !h.serve ? this.open.row : null;
    if (!row) {
      this.close();
      row = this.add(h.slot, h.ai, h.at);
      row.serve = h.serve;
      const s = this.serveSwing.get(h.slot);
      if (h.serve && s) describe(row, s, h.timing);
    }
    this.open = null;
    row.by_ai = h.ai;
    row.outcome = 'hit';
    if (h.timing !== null) row.timing_ms = ms(h.timing);
    row.shot = h.shot;
    row.kind = h.kind ?? null;
    row.quality = h.quality;
    row.target_x = round(h.target.x, 2);
    row.target_z = round(h.target.z, 2);
    if (h.serve) {
      this.serveAt = h.at;
      this.hits = 0;
      this.serveSwing.clear();
    }
    this.hits++;
    this.flight++;
    this.last = row;
  }

  point(team: 0 | 1, reason: string, at: number): void {
    this.dropUnreached(at);
    this.ended = { team, reason, at };
    if (this.last) {
      const won = teamOf(this.last.slot) === team;
      this.last.landed = won ? 'in' : reason === 'doubleFault' ? 'fault' : reason;
    }
  }

  serveMissed(m: Parameters<MatchLog['serveMissed']>[0]): void {
    const row = this.add(m.slot, m.ai, m.at);
    row.serve = true;
    const s = this.serveSwing.get(m.slot);
    if (s) describe(row, s, m.timing);
    row.timing_ms = ms(m.timing);
    row.outcome = m.timing < 0 ? 'early' : 'late';
    this.serveSwing.clear();
  }

  serveAgain(why: 'fault' | 'let', at: number): void {
    this.dropUnreached(at);
    this.close();
    if (this.last) this.last.landed = why;
  }

  // --- what the host says ---------------------------------------------------

  /** Once a frame, after the match has stepped `dt` s; `frameMs` is how long the frame really took. Gives back a point once its score is known. */
  frame(view: GameView, dt: number, frameMs: number, isHuman: (slot: number) => boolean): PointRecord | null {
    this.tick(view, dt, frameMs, isHuman);
    if (view.threat) this.warnedSlot = view.threat.slot;
    else if (this.warnedSlot !== null) {
      // The smash it warned of has been hit: this is the ball the other side now faces.
      if (this.open && this.last?.slot === this.warnedSlot) this.open.row.warned = true;
      this.warnedSlot = null;
    }
    return this.ended && (view.atServeBoundary || view.winner !== null) ? this.take(view) : null;
  }

  // ---------------------------------------------------------------------------

  private take(view: GameView): PointRecord {
    this.close();
    const { team, reason, at } = this.ended!;
    const { games, points } = view.hudScore;
    const shots = this.rows.sort((a, b) => a.at_s - b.at_s).slice(-LIMITS.shots);
    shots.forEach((r, i) => { r.no = i + 1; r.at_s = round(r.at_s, 2); });
    const record: PointRecord = {
      point: {
        no: ++this.pointNo, server_slot: shots.find((r) => r.serve)?.slot ?? null, winner_team: team, reason, last_slot: this.last?.slot ?? null,
        hits: this.hits, seconds: round(Math.max(0, at - this.serveAt), 2),
        score_after: view.winner !== null ? view.resultLabel : `${games ? `${games.join('-')} ` : ''}${points.join('-')}`,
      },
      shots,
    };
    this.rows = [];
    this.last = null;
    this.ended = null;
    this.hits = 0;
    this.strays = 0;
    this.serveSwing.clear();
    return record;
  }

  /** The ball never got as far as a contact it was still short of: nobody had that chance. */
  private dropUnreached(at: number): void {
    if (!this.open || this.open.row.at_s <= at || this.open.counted) return;
    this.rows.splice(this.rows.indexOf(this.open.row), 1);
    this.open = null;
  }

  private add(slot: number, ai: boolean, at: number): ShotRow {
    const row: ShotRow = {
      no: 0, slot, by_ai: ai, serve: false, at_s: at,
      faced: null, faced_kind: null, time_s: null, run_m: null, height_m: null, warned: false,
      outcome: 'none', ...NO_SWING, early_swings: 0, extra_swings: 0,
      shot: null, kind: null, quality: null, lane: null, target_x: null, target_z: null, landed: null, ai: null,
    };
    this.rows.push(row);
    return row;
  }

  /** The open chance is over without a hit: say why, unless a late swing already has. */
  private close(): void {
    const o = this.open;
    this.open = null;
    if (!o || o.row.outcome !== 'none') return;
    if (o.counted || o.row.ai) o.row.outcome = 'missed';
    else if (o.row.early_swings > 0) o.row.outcome = 'early';
  }
}

function describe(row: ShotRow, s: SwingFacts, timing: number | null): void {
  row.timing_ms = timing === null ? null : ms(timing);
  row.power = round(s.power);
  row.side = s.side;
  row.tip_deg = s.tip === undefined ? null : round(s.tip, 1);
  row.point_deg = s.point === undefined ? null : round(s.point, 1);
  row.head_deg = s.head === undefined ? null : round(s.head, 1);
  row.way_deg = s.way === undefined ? null : round(s.way, 1);
  row.steer = s.steer === undefined ? null : round(s.steer, 2);
  row.drop_button = s.drop === true;
  row.delay_ms = ms(s.ageSec);
  row.lane = s.lane ?? null;
}
