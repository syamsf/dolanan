import { isBallDead, PHYS, stepBall, type Ball } from './ball.ts';
import { isInCourt, teamOfZ, type CourtMode, type ServeSide } from './court.ts';
import { serveOutcome } from './serve.ts';
import type { Vec3 } from '../../core/vec.ts';

/** A ball with no hit or distinct bounce for this long is dead. */
export const DEAD_AFTER = 4;
/** A bounce is distinct (not rolling) if the ball rose above `rise` m or `gap` s passed since the last one. */
const ROLL = { rise: 0.1, gap: 0.15 } as const;

export type FlightEvent = { type: 'net' } | { type: 'bounce'; pos: Vec3; inside: boolean };
/** Any event list that accepts flight events (e.g. MatchEvent[]). */
export type FlightEventSink = { push(e: FlightEvent): unknown };

export type FlightOutcome =
  | { kind: 'serveIn' }
  | { kind: 'let' }
  | { kind: 'fault' }
  | { kind: 'point'; team: 0 | 1; reason: 'out' | 'net' | 'doubleBounce' | 'dead' };

const other = (t: 0 | 1): 0 | 1 => (t === 0 ? 1 : 0);

/** Rule-keeping for the ball since it last left a racket (a serve or a rally shot). */
export class Flight {
  private hitTeam: 0 | 1 = 0;
  /** Set while a serve is in the air, until its first bounce. */
  private serveSide: ServeSide | null = null;
  private netTouched = false;
  private bounces: [number, number] = [0, 0];
  private lastEventT = 0;
  private lastBounceT = -Infinity;
  private peakY = 0;

  constructor(private readonly mode: CourtMode) {}

  /** The ball left `team`'s racket at time `t`; pass `serveSide` for a serve. */
  launch(team: 0 | 1, t: number, ball: Ball, serveSide: ServeSide | null = null): void {
    this.hitTeam = team;
    this.serveSide = serveSide;
    this.netTouched = false;
    this.bounces = [0, 0];
    this.lastEventT = t;
    this.lastBounceT = -Infinity;
    this.peakY = ball.pos.y;
  }

  /** Advance `ball` by PHYS.dt from time `t`, pushing net/bounce events; returns what the rules decided, if anything. */
  step(ball: Ball, t: number, ev: FlightEventSink): FlightOutcome | null {
    for (const e of stepBall(ball, PHYS.dt)) {
      if (e.type === 'net') {
        if (!this.netTouched) ev.push({ type: 'net' });
        this.netTouched = true;
        continue;
      }
      const distinct = this.peakY > ROLL.rise || t - this.lastBounceT >= ROLL.gap;
      this.lastBounceT = t;
      this.peakY = 0;
      if (!distinct) continue; // rolling: ends via isBallDead / DEAD_AFTER
      this.lastEventT = t;
      const out = this.serveSide ? this.serveBounce(e.pos, this.serveSide, ev) : this.rallyBounce(e.pos, ev);
      if (out) return out;
    }
    this.peakY = Math.max(this.peakY, ball.pos.y);
    if (isBallDead(ball) || t - this.lastEventT > DEAD_AFTER) {
      if (this.serveSide) return { kind: 'fault' };
      return { kind: 'point', team: other(teamOfZ(ball.pos.z)), reason: 'dead' };
    }
    return null;
  }

  private serveBounce(pos: Vec3, side: ServeSide, ev: FlightEventSink): FlightOutcome {
    const receiver = other(this.hitTeam);
    const outcome = serveOutcome(pos, receiver, side, this.netTouched);
    ev.push({ type: 'bounce', pos, inside: outcome !== 'fault' });
    if (outcome === 'fault') return { kind: 'fault' };
    if (outcome === 'let') return { kind: 'let' };
    this.serveSide = null; // now a rally ball that has bounced once on the receiver's side
    this.bounces[receiver] = 1;
    return { kind: 'serveIn' };
  }

  private rallyBounce(pos: Vec3, ev: FlightEventSink): FlightOutcome | null {
    const receiver = other(this.hitTeam);
    const side = teamOfZ(pos.z);
    const inside = side === receiver && isInCourt(pos, receiver, this.mode);
    ev.push({ type: 'bounce', pos, inside });
    if (side !== receiver) return { kind: 'point', team: receiver, reason: 'net' }; // never crossed the net
    this.bounces[receiver]++;
    if (this.bounces[receiver] === 1) return inside ? null : { kind: 'point', team: receiver, reason: 'out' };
    return { kind: 'point', team: this.hitTeam, reason: 'doubleBounce' };
  }
}
