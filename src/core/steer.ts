import type { SwingSide } from '../shared/protocol.ts';
import { supersedes, type SwingMark } from './windup.ts';

/** What a phone says of a swing at contact; the headings are compass directions of its own, only good for comparing. */
export interface SwingMotion {
  side: SwingSide;
  /** How far the racket's tip is up, degrees. */
  tip?: number;
  /** Where the racket points, degrees, + = right. */
  head?: number;
  /** Where its tip travels. */
  way?: number;
  /** When, on the phone's clock, ms, and how hard: they tell a wind-up from the swing after it. */
  t?: number;
  power?: number;
}

export const STEER = {
  /** A racket this far up or down, degrees, points nowhere: the way its tip goes tells the direction. */
  steep: 65,
  /** The tip travels to within so much of where the racket points, or of the opposite: it goes over the top, as overhead, and not round to either side. */
  over: 25,
  /** A backhand points so far to the left of a forehand that sends it the same way, degrees. */
  back: 110,
  /** So far from the middle is as wide as it goes, degrees. */
  wide: 45,
  /** The middle is that of so many swings, known from `least` on. */
  swings: 12, least: 3,
} as const;

const wrap = (d: number): number => ((d + 180) % 360 + 360) % 360 - 180;

/** The median of directions, measured around their mean so that the seam at 180 degrees does not split them. */
function middle(dirs: readonly number[]): number {
  const sum = (f: (r: number) => number): number => dirs.reduce((s, d) => s + f((d * Math.PI) / 180), 0);
  const mean = (Math.atan2(sum(Math.sin), sum(Math.cos)) * 180) / Math.PI;
  const off = dirs.map((d) => wrap(d - mean)).sort((a, b) => a - b);
  const half = off.length >> 1;
  return mean + (off.length % 2 === 1 ? off[half]! : (off[half - 1]! + off[half]!) / 2);
}

/**
 * Makes sense of one phone's swings: which side they are from, though the phone may be held either way round, and how far
 * to the left or right they go. Nobody says where straight ahead is; it is the middle of the last swings.
 */
export class SwingSense {
  private readonly last: number[] = [];
  /** The phone's word on the side was wrong on the last swing that could be checked: it is held the other way round. */
  private turned = false;
  /** The swing before, if its direction is the newest of `last`. */
  private before: SwingMark | null = null;

  /** `steer`: from -1, left, to 1, right, as the player sees it; absent when the phone does not say. */
  read(m: SwingMotion): { side: SwingSide; steer?: number } {
    const side = this.sideOf(m);
    const dir = directionOf(m, side);
    const mark = m.t === undefined || m.power === undefined ? null : { ms: m.t, side, power: m.power };
    if (this.before && mark && supersedes(this.before, mark)) this.last.pop(); // it was the arm going back, and went nowhere
    this.before = dir === null ? null : mark;
    if (dir === null) return { side };
    const steer = this.last.length < STEER.least ? 0 : Math.min(1, Math.max(-1, wrap(dir - middle(this.last)) / STEER.wide));
    this.last.push(dir);
    if (this.last.length > STEER.swings) this.last.shift();
    return { side, steer };
  }

  private sideOf(m: SwingMotion): SwingSide {
    const { side, head, way } = m;
    if (side === 'auto') return side;
    if (goesRound(m)) {
      const real = wrap(way! - head!) < 0 ? 'fore' : 'back';
      this.turned = real !== side;
      return real;
    }
    return this.turned ? (side === 'fore' ? 'back' : 'fore') : side;
  }
}

/** Its tip goes round the player, so that it can be told to which side. */
function goesRound({ tip = 0, head, way }: SwingMotion): boolean {
  if (head === undefined || way === undefined || Math.abs(tip) > STEER.steep) return false;
  const apart = Math.abs(wrap(way - head));
  return apart >= STEER.over && apart <= 180 - STEER.over;
}

/** One direction for every stroke, or null when the phone does not say. */
function directionOf(m: SwingMotion, side: SwingSide): number | null {
  const { head, way } = m;
  if (way !== undefined && !goesRound(m)) return way + 90;
  if (head === undefined) return null;
  return side === 'back' ? head + STEER.back : head;
}
