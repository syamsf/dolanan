import type { GameView, ThrowFacts } from './game.ts';
import { round, Tally } from './tally.ts';
import type { ThrowRow } from '../shared/matchData.ts';

const DEG = 180 / Math.PI;
const bits = (pins: readonly boolean[]): string => pins.map((up) => (up ? '1' : '0')).join('');

/** Turns the throws of a match into rows. */
export class ThrowRecorder extends Tally {
  private no = 0;

  frame(view: GameView, dt: number, frameMs: number, isHuman: (slot: number) => boolean): null {
    this.tick(view, dt, frameMs, isHuman);
    return null; // a throw is told by its own event
  }

  thrown(t: ThrowFacts): { throw: ThrowRow } {
    const { phone } = t;
    if (phone?.ageSec !== undefined) this.delayed(t.slot, phone.ageSec);
    const opt = (v: number | null | undefined, digits: number): number | null => (v == null ? null : round(v, digits));
    return {
      throw: {
        no: ++this.no, slot: t.slot, by_ai: t.ai, frame: t.frame, ball: t.ball, fresh: t.fresh, at_s: round(this.clock, 1),
        place_m: round(t.x), aimed_deg: t.aimed === null ? null : round(t.aimed * DEG, 2), angle_deg: round(t.angle * DEG, 2),
        speed_kmh: round(t.speed * 3.6, 1), curve: round(t.curve, 2), gutter: t.gutter,
        stood: bits(t.stood), remained: bits(t.left), felled: t.stood.filter(Boolean).length - t.left.filter(Boolean).length,
        dps: opt(phone?.dps, 0), twist_deg: opt(phone?.twist, 1), heading_deg: opt(phone?.dir, 1), delay_ms: opt(phone?.ageSec === undefined ? null : phone.ageSec * 1000, 0),
      },
    };
  }
}
