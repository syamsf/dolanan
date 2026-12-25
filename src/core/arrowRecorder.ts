import type { ArrowFacts, GameView } from './game.ts';
import { round, Tally } from './tally.ts';
import type { ArrowRow } from '../shared/matchData.ts';

/** Turns the arrows of a match into rows. */
export class ArrowRecorder extends Tally {
  private no = 0;

  frame(view: GameView, dt: number, frameMs: number, isHuman: (slot: number) => boolean): null {
    this.tick(view, dt, frameMs, isHuman);
    return null; // an arrow is told by its own event
  }

  shot(a: ArrowFacts): { arrow: ArrowRow } {
    const { phone } = a;
    if (phone) this.delayed(a.slot, phone.ageSec);
    const opt = (v: number | null | undefined, digits: number): number | null => (v == null ? null : round(v, digits));
    return {
      arrow: {
        no: ++this.no, slot: a.slot, by_ai: a.ai, target: a.target, arrow: a.arrow, at_s: round(this.clock, 1),
        dist_m: a.dist, moving: a.moving, wind_ms: round(a.wind, 2), yaw_deg: round(a.yaw, 2), pitch_deg: round(a.pitch, 2), pull: round(a.pull, 2),
        off_x_m: opt(a.dx, 4), off_y_m: opt(a.dy, 4), points: a.points, kite: a.kite,
        kind: a.kind, lull_ms: round(a.lull, 2), gust_ms: round(a.gust, 2), golden: a.golden,
        hold: phone?.hold ?? null, shake_deg: opt(phone?.shake, 3), jerk_deg: opt(phone?.jerk, 3), aim_s: opt(phone?.sec, 1), delay_ms: opt(phone && phone.ageSec * 1000, 0),
      },
    };
  }
}
