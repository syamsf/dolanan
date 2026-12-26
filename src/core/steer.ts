import type { SwingSide } from '../shared/protocol.ts';

/** What a phone says of a swing at contact; the headings are compass directions of its own, only good for comparing. */
export interface SwingMotion {
  side: SwingSide;
  /** How far the racket's tip is up, degrees. */
  tip?: number;
  /** Where the racket points, degrees, + = right. */
  head?: number;
  /** Where its tip travels. */
  way?: number;
}

export const STEER = {
  /** A racket this far up or down, degrees, points nowhere: the way its tip goes tells the direction. */
  steep: 65,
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

  /** `steer`: from -1, left, to 1, right, as the player sees it; absent when the phone does not say. */
  read(m: SwingMotion): { side: SwingSide; steer?: number } {
    const side = this.sideOf(m);
    const dir = directionOf(m, side);
    if (dir === null) return { side };
    const steer = this.last.length < STEER.least ? 0 : Math.min(1, Math.max(-1, wrap(dir - middle(this.last)) / STEER.wide));
    this.last.push(dir);
    if (this.last.length > STEER.swings) this.last.shift();
    return { side, steer };
  }

  private sideOf({ side, tip = 0, head, way }: SwingMotion): SwingSide {
    if (side === 'auto') return side;
    if (head !== undefined && way !== undefined && Math.abs(tip) <= STEER.steep) {
      const real = wrap(way - head) < 0 ? 'fore' : 'back';
      this.turned = real !== side;
      return real;
    }
    return this.turned ? (side === 'fore' ? 'back' : 'fore') : side;
  }
}

/** One direction for every stroke, or null when the phone does not say. */
function directionOf({ tip = 0, head, way }: SwingMotion, side: SwingSide): number | null {
  if (way !== undefined && (head === undefined || Math.abs(tip) > STEER.steep)) return way + 90;
  if (head === undefined) return null;
  return side === 'back' ? head + STEER.back : head;
}
