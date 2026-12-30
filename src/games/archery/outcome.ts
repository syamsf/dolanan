import { add, scale, v3, type Vec3 } from '../../core/vec.ts';
import { balloonAt, centreAt, crossing, HEDGE, pointsAt, rightOf, type Target } from './course.ts';
import { landing, placeAt, reach, wayAt, type Arrow } from './flight.ts';
import { hitsKite } from './kites.ts';
import { windAt, type Air } from './wind.ts';

/** When an arrow leaves: s into the match, and into the player's turn, for the wind that `air` tells. */
export interface Moment { clock: number; since: number; air: Air }

/**
 * What an arrow comes to, settled as it leaves. `t`: s after that; `pos`: where. `what`: the first thing in its way.
 * `dx`, `dy`: from the target's middle, or the nearest balloon's, where it crossed its plane, + = the archer's right and up, m.
 */
export interface Outcome {
  t: number; pos: Vec3; points: number;
  what: 'target' | 'balloon' | 'hedge' | 'kite' | 'ground';
  /** Which one it pops. */
  balloon: number | null;
  dx: number | null; dy: number | null;
}

/** It goes this far into the hedge, m. */
const INTO = 0.3;

/** When an arrow goes into the hedge, from the front or from above, s after it left; null when it goes over or past it. */
export function intoHedge(a: Arrow, target: Target): number | null {
  if (target.kind !== 'hedge') return null;
  const r = rightOf(target);
  const [front, back] = [reach(a, target.yaw, HEDGE.at - HEDGE.deep / 2), reach(a, target.yaw, HEDGE.at + HEDGE.deep / 2)];
  if (!front || Math.abs(front.pos.x * r.x + front.pos.z * r.z) > HEDGE.half) return null;
  if (front.pos.y < HEDGE.high) return front.t;
  if (back && back.pos.y >= HEDGE.high) return null; // it flies in an arc, so it was over it all the way
  let [over, under] = [front.t, back?.t ?? front.t + HEDGE.deep / 5];
  for (let i = 0; i < 20; i++) {
    const mid = (over + under) / 2;
    if (placeAt(a, mid).y >= HEDGE.high) over = mid;
    else under = mid;
  }
  return under;
}

/** `popped`: the balloons that are gone. `kite`: the one that hides here, until it has been hit. `burns`: it goes through the hedge. */
export function outcome(a: Arrow, target: Target, { clock, since, air }: Moment, popped: readonly number[], kite: Vec3 | null, burns = false): Outcome {
  const none = { points: 0, balloon: null, dx: null, dy: null } as const;
  const stops = burns ? null : intoHedge(a, target);
  if (stops !== null) {
    const v = wayAt(a, stops);
    const t = stops + INTO / Math.hypot(v.x, v.y, v.z);
    return { ...none, t, pos: placeAt(a, t), what: 'hedge' };
  }

  let past: Pick<Outcome, 'dx' | 'dy'> = none;
  if (target.balloons) {
    const near = target.balloons.flatMap((b, i) => {
      const at = popped.includes(i) ? null : crossing(a, target, clock, (sec) => balloonAt(target, i, clock + sec, windAt(air, since + sec)));
      return at ? [{ ...at, i, b, off: Math.hypot(at.dx, at.dy) - b.r }] : [];
    }).sort((p, q) => p.off - q.off)[0];
    if (near && near.off <= 0) return { t: near.t, pos: placeAt(a, near.t), points: near.b.points, what: 'balloon', balloon: near.i, dx: near.dx, dy: near.dy };
    if (near) past = { dx: near.dx, dy: near.dy };
  } else {
    const at = crossing(a, target, clock);
    const points = at ? pointsAt(Math.hypot(at.dx, at.dy)) : 0;
    if (at && points > 0) return { t: at.t, pos: placeAt(a, at.t), points, what: 'target', balloon: null, dx: at.dx, dy: at.dy };
    if (at) past = { dx: at.dx, dy: at.dy };
  }

  const at = kite ? hitsKite(a, kite) : null; // never behind what stands there, so an arrow has one or the other
  if (at !== null) return { ...none, t: at, pos: placeAt(a, at), points: 10, what: 'kite' };
  return { ...none, ...past, ...landing(a), what: 'ground' };
}

/** How far what it hits will have moved on from where a player saw it who saw everything `ago` s late, m. */
export function movedOn(o: Outcome, target: Target, { clock, since, air }: Moment, ago: number): Vec3 {
  const spot = (late: number): Vec3 => (o.balloon === null ? centreAt(target, clock + o.t - late) : balloonAt(target, o.balloon, clock + o.t - late, windAt(air, since + o.t - late)));
  return ago === 0 || (o.what !== 'target' && o.what !== 'balloon') ? v3(0, 0, 0) : add(spot(0), scale(spot(ago), -1));
}
