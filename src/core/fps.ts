import type { LatencyColor } from './helpers.ts';

/** The time that is counted over, and how long a number stands, ms: one that changes with every picture cannot be read. */
const OVER = 1000;
const STANDS = 500;
/** Longer than this between two pictures, ms, and nobody was looking at the page. */
const AWAY = 2000;

/** How many pictures a second there are now. Told once a picture how long after the last one it came. */
export class Fps {
  /** To be shown; null until it is known. */
  shown: number | null = null;
  private took: number[] = [];
  private sum = 0;
  private since = 0;

  next(ms: number): void {
    if (!(ms > 0)) return;
    if (ms > AWAY) {
      this.took = [];
      this.sum = this.since = 0;
      return;
    }
    this.took.push(ms);
    this.sum += ms;
    this.since += ms;
    while (this.sum - this.took[0]! >= OVER) this.sum -= this.took.shift()!;
    if (this.since < STANDS) return;
    this.since = 0;
    this.shown = Math.round((1000 * this.took.length) / this.sum);
  }
}

/** A match has to be this long, ms, before anything is said about all of it: it begins with things that are loaded. */
const ENOUGH = 10_000;

/** ... and in a whole match. */
export class WholeFps {
  private n = 0;
  private sum = 0;

  next(ms: number): void {
    if (!(ms > 0) || ms > AWAY) return;
    this.n++;
    this.sum += ms;
  }

  get fps(): number | null {
    return this.sum < ENOUGH ? null : Math.round((1000 * this.n) / this.sum);
  }
}

/** Below this a match ran slowly. A browser that saves power draws 30. */
export const SLOW_FPS = 25;

export const fpsColor = (fps: number): LatencyColor => (fps >= 50 ? 'green' : fps >= 30 ? 'yellow' : 'red');
