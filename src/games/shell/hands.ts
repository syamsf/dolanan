import type { Blade } from '../../shared/protocol.ts';

export type { Blade };

/**
 * Fitted to real hands (tests/games/shell/hand-moves.json). `stroke`: so far is a full reach, m. `push`, `place`: the speed and the
 * place are forgotten in so long, ms, and `middle`: what the hand moves around is found in so long. `gap`: no news for longer.
 * `quiet`: pushes below this are nothing, cm/s2.
 */
export const HAND = { stroke: 0.1, push: 350, place: 600, middle: 450, gap: 300, quiet: 45 } as const;
/** What readings are off by is their average over so long, ms. */
const SLOW = 1500;
const MOST = 1.25;
/** The way the hand goes is that of its pushes in the last while, ms; `LONG`: how much speaks for the phone's long side from the start, (m/s2)2 s; `TURN`: how fast it is found, for each reading of 5 ms. */
const WHILE = 800;
const LONG = 0.4;
const TURN = 0.05;

/** Along the phone's short and long side. */
type Pair = [x: number, y: number];

/**
 * From a phone's readings to where the hand is along the way it goes: + while the phone's top end goes forward.
 * A phone lies askew in a hand that holds it tight, by some 45 degrees, so the way is found from the pushes, in the plane of its screen.
 */
export class TableHand {
  private job: string | null = null;
  private last = -Infinity;
  private off: Pair = [0, 0];
  private speed: Pair = [0, 0];
  private place: Pair = [0, 0];
  private middle: Pair = [0, 0];
  private way: Pair = [0, 1];
  /** Of the pushes in the last while: x by x, x by y, y by y. */
  private sums = [0, 0, 0] as [number, number, number];

  /** Where the hand is now, -1 back to 1 forward, or null: nothing to tell. */
  feed({ t, step, g }: Blade, job: string | null): number | null {
    if (job !== this.job) this.anew(job);
    if (job === null || t <= this.last) return null;
    if (t - this.last > HAND.gap) this.speed = [0, 0];
    this.last = t;
    for (let i = 3; i + 1 < g.length; i += 6) this.push([g[i]!, g[i + 1]!], step);
    const at = (this.place[0] - this.middle[0]) * this.way[0] + (this.place[1] - this.middle[1]) * this.way[1];
    return Math.min(MOST, Math.max(-MOST, at / HAND.stroke));
  }

  private anew(job: string | null): void {
    this.job = job;
    this.last = -Infinity;
    this.off = [0, 0];
    this.speed = [0, 0];
    this.place = [0, 0];
    this.middle = [0, 0];
    this.way = [0, 1];
    this.sums = [0, 0, 0];
  }

  private push(felt: Pair, ms: number): void {
    const a = felt.map((v, i) => v - (this.off[i]! += (v - this.off[i]!) * (ms / SLOW))) as Pair;
    const [x, y] = Math.hypot(...a) < HAND.quiet ? [0, 0] : [a[0] / 100, a[1] / 100];
    [x, y].forEach((v, i) => {
      this.speed[i] = (this.speed[i]! + v * (ms / 1000)) * Math.exp(-ms / HAND.push);
      this.place[i] = (this.place[i]! + this.speed[i]! * (ms / 1000)) * Math.exp(-ms / HAND.place);
      this.middle[i]! += (this.place[i]! - this.middle[i]!) * (ms / HAND.middle);
    });
    this.find(x, y, ms);
  }

  /** The way turns to where most pushes go, from where it is: so it never jumps to its opposite. */
  private find(x: number, y: number, ms: number): void {
    const less = Math.exp(-ms / WHILE);
    const [xx, xy, yy] = this.sums = [this.sums[0] * less + (x * x * ms) / 1000, this.sums[1] * less + (x * y * ms) / 1000, this.sums[2] * less + (y * y * ms) / 1000];
    const [wx, wy] = this.way;
    const to: Pair = [xx * wx + xy * wy, xy * wx + (yy + LONG) * wy];
    const far = Math.hypot(...to);
    const k = TURN * (ms / 5);
    const next: Pair = [wx + (to[0] / far - wx) * k, wy + (to[1] / far - wy) * k];
    const size = Math.hypot(...next);
    this.way = [next[0] / size, next[1] / size];
  }
}
