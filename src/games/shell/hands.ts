import type { Blade } from '../../shared/protocol.ts';
import type { Part } from './moves.ts';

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

/** How a phone tells where the hand is, for one movement. */
interface Reader { read(m: Blade, gap: boolean): number }

/**
 * Where the hand is along the way it goes: + while the phone's top end goes forward.
 * A phone lies askew in a hand that holds it tight, by some 45 degrees, so the way is found from the pushes, in the plane of its screen.
 */
class Stroke implements Reader {
  private readonly off: Pair = [0, 0];
  private speed: Pair = [0, 0];
  private readonly place: Pair = [0, 0];
  private readonly middle: Pair = [0, 0];
  private way: Pair = [0, 1];
  /** Of the pushes in the last while: x by x, x by y, y by y. */
  private sums: [number, number, number] = [0, 0, 0];

  /** `more`: one push is told so much larger: it fades while it goes on. `any`: any way will do, and + is either end of it. Otherwise it is most likely that of the phone's long side. */
  constructor(private readonly any = false, private readonly more = 1) {}

  read({ step, g }: Blade, gap: boolean): number {
    if (gap) this.speed = [0, 0];
    for (let i = 3; i + 1 < g.length; i += 6) this.push([g[i]!, g[i + 1]!], step);
    return ((this.place[0] - this.middle[0]) * this.way[0] + (this.place[1] - this.middle[1]) * this.way[1]) * this.more / HAND.stroke;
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
    if (this.any) {
      const at = Math.atan2(2 * xy, xx - yy) / 2;
      const same = Math.cos(at) * wx + Math.sin(at) * wy < 0 ? -1 : 1;
      this.way = [Math.cos(at) * same, Math.sin(at) * same];
      return;
    }
    const to: Pair = [xx * wx + xy * wy, xy * wx + (yy + LONG) * wy];
    const far = Math.hypot(...to);
    const k = TURN * (ms / 5);
    const next: Pair = [wx + (to[0] / far - wx) * k, wy + (to[1] / far - wy) * k];
    const size = Math.hypot(...next);
    this.way = [next[0] / size, next[1] / size];
  }
}

type Quat = Blade['q'];
const DEG = 180 / Math.PI;
/** How far the phone's top end points up, degrees. It does not matter which way the player faces, nor which way the screen does. */
const topOf = ([w, x, y, z]: Quat): number => Math.asin(Math.min(1, Math.max(-1, 2 * (y * z + w * x)))) * DEG;
/** Which way the screen faces. */
const faceOf = ([w, x, y, z]: Quat): [number, number, number] => [2 * (x * z + w * y), 2 * (y * z - w * x), 1 - 2 * (x * x + y * y)];
const between = (v: number, from: number, to: number): number => Math.min(1, Math.max(0, (v - from) / (to - from)));

/** To the eye: 0 at `from` degrees and 1 at `to`; whoever holds the phone rather upright has to lift it by `more` before it counts, and by `lift` for all of it. */
const EYE = { from: 20, to: 65, more: 8, lift: 18, last: 70 };
function lifting(): Reader {
  let low = 90;
  return {
    read({ q }) {
      const top = topOf(q);
      low = Math.min(low, top);
      const from = Math.min(EYE.last, Math.max(EYE.from, low + EYE.more));
      return between(top, from, Math.max(EYE.to, from + EYE.lift));
    },
  };
}
/** To the mouth: tipped so far from the most upright it was, degrees. A hand that walks tips it by less than `from`. */
const TIP = { from: 20, to: 70 };
function tipping(): Reader {
  let high = -90;
  return { read: ({ q }) => between(high = Math.max(high, topOf(q)), topOf(q) + TIP.from, topOf(q) + TIP.to) };
}
/** The flame: -1 when the top end has sunk by so much, degrees, since it was lit; where it was then is the average of so long, ms. */
const SINK = { most: 45, lit: 200 };
function sinking(): Reader {
  let [sum, n, from] = [0, 0, 0];
  return {
    read({ t, q }) {
      from ||= t;
      if (t - from <= SINK.lit) {
        sum += topOf(q);
        n++;
        return 0;
      }
      return (topOf(q) - sum / n) / SINK.most;
    },
  };
}
/** A flick of the wrist: the top end against where it was in the last while, ms: 1 at so many degrees. */
const FLICK = { while: 600, most: 35 };
function flicking(): Reader {
  let middle: number | null = null;
  let last = 0;
  return {
    read({ t, q }, gap) {
      const top = topOf(q);
      middle = middle === null || gap ? top : middle + (top - middle) * (1 - Math.exp((last - t) / FLICK.while));
      last = t;
      return (top - middle) / FLICK.most;
    },
  };
}
/** A card: 1 when the screen faces so many degrees away from where it did. */
const FACE = 150;
function turning(): Reader {
  let first: [number, number, number] | null = null;
  return {
    read({ q }) {
      const now = faceOf(q);
      first ??= now;
      const same = first.reduce((n, v, i) => n + v * now[i]!, 0);
      return Math.acos(Math.min(1, Math.max(-1, same))) * DEG / FACE;
    },
  };
}

/** A trap: -1 when the phone lies within so many degrees of flat, either side up. It has to be lifted by `more` first: one that lay there all the time was not laid down. */
const FLAT = { most: 20, more: 30 };
function laying(): Reader {
  let lifted = false;
  return {
    read({ q }) {
      const off = Math.acos(Math.min(1, Math.abs(faceOf(q)[2]))) * DEG;
      lifted ||= off > FLAT.more;
      return lifted && off < FLAT.most ? -1 : 0;
    },
  };
}
/** Turning a screw: how far the right side is down against where it was in the last while, ms: 1 at so many degrees. */
const SCREW = { while: 900, most: 40 };
function screwing(): Reader {
  let middle: number | null = null;
  let last = 0;
  return {
    read({ t, q: [w, x, y, z] }, gap) {
      const right = -Math.asin(Math.min(1, Math.max(-1, 2 * (x * z - w * y)))) * DEG;
      middle = middle === null || gap ? right : middle + (right - middle) * (1 - Math.exp((last - t) / SCREW.while));
      last = t;
      return (right - middle) / SCREW.most;
    },
  };
}

/** A single push, not to and fro. */
const PUSHED = { shell: 2, bag: 2.8 };
const READERS: Partial<Record<string, () => Reader>> = {
  mirror: laying, cracker: laying, driver: screwing, oil: tipping, dice: flicking, chili: flicking, shaker: () => new Stroke(true), bag: () => new Stroke(true, PUSHED.bag), spare: () => new Stroke(false, PUSHED.shell), carbon: () => new Stroke(true), chalk: () => new Stroke(true),
  magnifier: lifting, tea: tipping, flame: sinking, cuffs: flicking, coin: flicking, card: turning, matches: () => new Stroke(true), remedy: () => new Stroke(true), bell: () => new Stroke(true),
} satisfies Partial<Record<Part, () => Reader>>;

/** From a phone's readings to where the hand is, for whatever is done with it now. */
export class TableHand {
  private part: string | null = null;
  private reader: Reader | null = null;
  private last = -Infinity;

  /** Where the hand is now, -1 to 1 as the movement has it, or null: nothing to tell. */
  feed(m: Blade, part: string | null): number | null {
    if (part !== this.part) {
      this.part = part;
      this.reader = part === null ? null : READERS[part]?.() ?? new Stroke();
      this.last = -Infinity;
    }
    if (!this.reader || part === 'doll' || m.t <= this.last) return null; // a squeeze cannot be felt
    const at = this.reader.read(m, m.t - this.last > HAND.gap);
    this.last = m.t;
    return Math.min(MOST, Math.max(-MOST, at));
  }
}
