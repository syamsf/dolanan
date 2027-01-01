import type { BladeInput, PlayerInput } from '../game.ts';

export type Way = 'up' | 'down' | 'left' | 'right';
/** A quick move of the hand, as the one who makes it sees it. `x`: from -1, their left, to 1, their right; `y`: the same, up is +; `power`: 0..1; `push`: straight ahead, and `dip`: how far down its tip went with it, deg. */
export interface Flick { way: Way; x: number; y: number; power: number; ageSec: number; push?: true; dip?: number; /** from a key: how long it was held, 0..1, and not how quick a hand was */ keyed?: true }

/** Sideways only if it is more to the side than up or down: a lift of an arm is never quite straight. */
const SIDEWAYS = 1.1;

/** The move in what a player did, if there is one. */
export function flickOf(i: PlayerInput): Flick | null {
  if (i.kind === 'stab') return { way: 'up', x: 0, y: 0, power: i.strength, ageSec: i.ageSec ?? 0, push: true, ...(i.dip === undefined ? {} : { dip: i.dip }), ...(i.keyed ? { keyed: true as const } : {}) };
  if (i.kind !== 'cut') return null;
  const l = Math.hypot(i.x, i.y) || 1;
  const [x, y] = [i.x / l, i.y / l];
  const way = Math.abs(x) > Math.abs(y) * SIDEWAYS ? (x > 0 ? 'right' : 'left') : y > 0 ? 'up' : 'down';
  return { way, x, y, power: i.strength, ageSec: i.ageSec ?? 0, ...(i.keyed ? { keyed: true as const } : {}) };
}

/** From so fast on a turn to a side is a swing, deg/s, and that is the strongest; for so many readings in a row; and no two within so many s. */
const ASIDE = { least: 340, most: 950, times: 3, rest: 0.35 } as const;
/**
 * Swings to a side of a phone that may be held any way. A sword that stands upright and falls to a side only comes down, for a sword (swordHand.ts), and one that turns about itself does not move at
 * all; but whoever holds a phone upright, as for the string of a bow, means left or right by both.
 */
export class Aside {
  private n = 0;
  private sign = 0;
  private f: { f: Flick; at: number } | null = null;
  private last = -9;

  /** `now`: match time, s. */
  hears(i: BladeInput, now: number): void {
    // + is to the left: falling over, and, as far as it stands upright, turning about itself.
    const left = ((i.spin.y + Math.max(0, i.way.y) * i.spin.z) * 180) / Math.PI;
    const ahead = Math.abs((i.spin.x * 180) / Math.PI);
    const sign = Math.abs(left) > ASIDE.least && Math.abs(left) > ahead ? -Math.sign(left) : 0;
    this.n = sign && sign === this.sign ? this.n + 1 : sign ? 1 : 0;
    this.sign = sign;
    if (this.n !== ASIDE.times || now - this.last < ASIDE.rest) return;
    this.last = now;
    this.f = { at: now, f: { way: sign > 0 ? 'right' : 'left', x: sign, y: 0, power: Math.min(1, (Math.abs(left) - 230) / (ASIDE.most - 230)), ageSec: i.ageSec } };
  }
  /** The swing since this was asked last, or else `other`, unless that is only the same one told as something else. */
  or(other: Flick | null, now: number): Flick | null {
    const own = this.f;
    this.f = null;
    if (own && now - own.at < 0.1) return { ...own.f, ageSec: own.f.ageSec + now - own.at };
    return other && other.ageSec > 0 && Math.abs(other.x) < 0.5 && now - this.last < ASIDE.rest ? null : other;
  }
}
