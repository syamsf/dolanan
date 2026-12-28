import { ITEMS, type ItemKind } from './rules.ts';

/** What is done with the hands: one of the things is used, or the gun is pumped. */
export type Job = ItemKind | 'pump';
export const JOBS = [...ITEMS, 'bell', 'pump'] as const satisfies readonly Job[];
/** What the hand has to do now: matches are struck, and then the flame is lowered. */
export type Part = Job | 'flame';
/** What just happened, for sound and buzz. */
export type What = 'stroke' | 'open' | 'light' | 'blown' | 'snap' | 'turned' | 'done';

/** Where the hand came from and is, -1..1 along its way, and how fast it is, in reaches a second. */
interface Step { from: number; at: number; sec: number; speed: number }
interface Way {
  /** 0..1; done at 1. */
  k: number;
  part?: Part;
  /** The pump was at its back. */
  open?: boolean;
  to(s: Step): What | null;
}

/** So far has the hand to go for a barrel, for a screw, to mix the shells, over the paper and along the letters, and how often one hears it on the way. */
const FAR = { saw: [11, 13], driver: [4.2, 8], shaker: [11, 11], carbon: [11, 11], chalk: [6.5, 9] } as const;
/** The saw follows the hand with so much play to either side: a hand that only trembles does not move it. */
const PLAY = 0.15;
/** The slide is at its back below this, and home again above that. */
const OPEN = -0.55;
const HOME = -0.18;
/** The magnifier is before the eyes above this, for so long, s; lowered, it loses so much a second. */
const LOOK = { up: 0.45, sec: 0.8, less: 1.5 };
/** The glass runs above this, and is empty in so long when fully tipped, s. */
const DRINK = { tip: 0.3, sec: 1.3, sips: 6 };
/** A match takes fire at this speed after so much of a stroke. The flame takes `carry` s to the lamp; it goes out at this speed, and lights the wick below `low` in so long. */
const STRIKE = { speed: 3.5, way: 0.45 };
const FLAME = { carry: 0.35, speed: 6.5, low: -0.42, sec: 0.75, less: 2, from: 0.3 };
/** Down at this speed for so far, twice, and up again by so much in between. */
const SNAP = { speed: 3, way: 0.5, up: 0.35, times: 2 };
/** Upwards, faster than this, and up there; `most` is as high as it goes. */
const FLICK = { speed: 3.5, up: 0.25, most: 16 };
const TURN = { over: 0.8, back: 0.25 };
const GRAB = { out: 0.55, back: 0 };
/** So many ways, to and fro, each at least so far. */
const SHAKE = { ways: 8, way: 0.5 };
/** A bell rings at each end of its way: twice to and fro. */
export const RINGS = 4;
/** A trap lies on the table below this, for so long, s; the oil runs above this; a doll is pressed. */
const LAY = { low: -0.45, sec: 1.05 };
export const POUR = { tip: 0.35, sec: 1.5, gulps: 7 };
const SQUEEZE = { by: 0.5, sec: 1.5, squeaks: 3 };
/** A shell is home above this, after so long, s. */
const PUSH = { home: 0.75, sec: 0.12 };
/** The bag is torn open at so much, and no faster than so much a second. */
const OPENS = { at: 0.86, most: 1.3, tears: 4 };

/** To and fro, `far` in all, in so many bites. `right`: only the way to that side counts, the way back is free. */
const strokes = (far: number, bites: number, right = false) => (): Way => {
  /** Where the tool is; the hand is somewhere around it. */
  let blade = 0;
  return {
    k: 0,
    to({ at }) {
      const way = Math.max(0, Math.abs(at - blade) - PLAY);
      const to = Math.sign(at - blade);
      blade += to * way;
      return ticks(this, this.k + (right && to < 0 ? 0 : way) / far, bites);
    },
  };
};
/** Held beyond `at` for so long, s; past it the other way it loses `less` times as fast. */
const held = (at: number, sec: number, bites: number, less = 0) => (): Way => ({
  k: 0,
  to(s) {
    const there = at > 0 ? s.at > at : s.at < at;
    return ticks(this, Math.max(0, this.k + (there ? s.sec : -less * s.sec) / sec), bites);
  },
});
/** Goes on to `k`, and says so at each of `n` marks. */
function ticks(w: Way, k: number, n: number): 'stroke' | null {
  const was = Math.floor(w.k * n);
  w.k = k;
  return Math.floor(k * n) > was ? 'stroke' : null;
}

const pump = (): Way => ({
  k: 0,
  open: false,
  to({ at }) {
    if (this.open) {
      this.k = at > HOME ? 1 : 0.9;
      return null;
    }
    this.open = at < OPEN;
    this.k = Math.min(0.9, Math.max(0, -at * 0.6));
    return this.open ? 'open' : null;
  },
});

const magnifier = (): Way => ({
  k: 0,
  to({ at, sec }) {
    this.k = Math.max(0, this.k + (at > LOOK.up ? sec / LOOK.sec : -sec * LOOK.less));
    return null;
  },
});

const tea = (): Way => ({ k: 0, to({ at, sec }) { return at > DRINK.tip ? ticks(this, this.k + (sec * Math.min(1, at)) / DRINK.sec, DRINK.sips) : null; } });

/** How far a hand has gone one way without turning round, faster than `least`; below 0 downwards. */
function oneWay(least: number): (s: Step) => number {
  let gone = 0;
  return ({ from, at, speed }) => {
    const way = at - from;
    if (way !== 0 && Math.sign(way) !== Math.sign(gone)) gone = 0;
    if (speed > least) gone += way;
    return gone;
  };
}

function spare(): Way {
  let home = 0;
  return {
    k: 0,
    to({ at, sec }) {
      home = at > PUSH.home ? home + sec : 0;
      this.k = home >= PUSH.sec ? 1 : Math.max(this.k, Math.min(0.95, at / PUSH.home));
      return null;
    },
  };
}
const bag = (): Way => ({
  k: 0,
  to({ at, sec }) {
    const k = this.k + Math.max(0, Math.min(sec * OPENS.most, Math.abs(at) - this.k));
    return ticks(this, k > OPENS.at ? 1 : k, OPENS.tears);
  },
});

function matches(): Way {
  let stroke = oneWay(STRIKE.speed);
  let lit = 0;
  return {
    k: 0,
    part: 'matches',
    to(s) {
      if (this.part === 'matches') {
        if (Math.abs(stroke(s)) < STRIKE.way) return null;
        this.part = 'flame';
        this.k = FLAME.from;
        lit = 0;
        return 'light';
      }
      lit += s.sec;
      if (lit < FLAME.carry) return null;
      if (s.speed > FLAME.speed) {
        this.part = 'matches';
        this.k = 0;
        stroke = oneWay(STRIKE.speed);
        return 'blown';
      }
      const more = s.at < FLAME.low ? s.sec / FLAME.sec : -s.sec * FLAME.less;
      this.k = Math.max(FLAME.from, this.k + more * (1 - FLAME.from));
      return null;
    },
  };
}

function cuffs(): Way {
  let stroke = oneWay(SNAP.speed);
  /** Where the hand was lowest since a snap; null when it was up again. */
  let low: number | null = null;
  return {
    k: 0,
    to(s) {
      if (low !== null) {
        low = Math.min(low, s.at);
        if (s.at <= low + SNAP.up) return null;
        low = null;
        stroke = oneWay(SNAP.speed);
      }
      if (stroke(s) > -SNAP.way) return null;
      low = s.at;
      this.k += 1 / SNAP.times;
      return 'snap';
    },
  };
}

const coin = (): Way => ({
  k: 0,
  to({ from, at, speed }) {
    if (at > from && at > FLICK.up && speed > FLICK.speed) this.k = 1;
    return null;
  },
});

/** There, and back again. */
const thereAndBack = (there: number, back: number, what: What) => (): Way => {
  let was = false;
  return {
    k: 0,
    to({ at }) {
      if (was) {
        this.k = at < back ? 1 : Math.max(this.k, Math.min(0.95, 1 - at * 0.45));
        return null;
      }
      this.k = Math.max(this.k, Math.min(0.5, (at / there) * 0.5));
      was = at > there;
      return was ? what : null;
    },
  };
};

/** To and fro, so many ways, wherever the hand turns round. */
const toAndFro = (ways: number) => (): Way => {
  /** The hand turned round here last, and the way it went since. */
  let turn = 0;
  let end = 0;
  let way = 0;
  return {
    k: 0,
    to({ at }) {
      if (way === 0 ? Math.abs(at - turn) < SHAKE.way : (at - end) * way > 0) {
        if (way !== 0) end = at;
        return null;
      }
      if (way !== 0 && Math.abs(at - end) < SHAKE.way) return null;
      way = Math.sign(at - (way === 0 ? turn : end));
      turn = end = at;
      return ticks(this, this.k + 1 / ways, ways);
    },
  };
};

const WAYS: Record<Job, () => Way> = {
  saw: strokes(...FAR.saw), pump, magnifier, tea, matches, cuffs, coin, remedy: toAndFro(SHAKE.ways), bell: toAndFro(RINGS),
  card: thereAndBack(TURN.over, TURN.back, 'turned'), glove: thereAndBack(GRAB.out, GRAB.back, 'snap'),
  mirror: held(LAY.low, LAY.sec, 1, 2), cracker: held(LAY.low, LAY.sec, 1, 2), driver: strokes(...FAR.driver, true), shaker: strokes(...FAR.shaker), spare,
  oil: held(POUR.tip, POUR.sec, POUR.gulps), dice: coin, bag, carbon: strokes(...FAR.carbon), chili: coin, doll: held(SQUEEZE.by, SQUEEZE.sec, SQUEEZE.squeaks), chalk: strokes(...FAR.chalk),
};

/** How far a movement is, from where the hand is. The dealer and a movement by itself go through the same. */
export class Move {
  private readonly way: Way;
  private at = 0;
  private quick = 0;
  private most = 0;

  readonly job: Job;

  // Not in one line: the report reads this file as it is, and Node does not know that shorthand.
  constructor(job: Job) {
    this.job = job;
    this.way = WAYS[job]();
  }

  /** 0..1 */
  get k(): number { return this.way.k; }
  get part(): Part { return this.way.part ?? this.job; }
  get along(): number { return this.at; }
  /** How fast the hand is, in reaches a second. */
  get speed(): number { return this.quick; }
  /** How hard it was done, 0..1: only for the looks of it. */
  get force(): number { return Math.min(1, this.most / FLICK.most); }
  get done(): boolean { return this.way.k >= 1; }
  /** The pump was at its back. */
  get opened(): boolean { return this.way.open === true; }

  /** The hand is `along` after `sec`. */
  to(along: number, sec: number): What | null {
    if (this.done || sec <= 0) return null;
    const { at: from } = this;
    this.quick += (Math.abs(along - from) / sec - this.quick) * Math.min(1, sec * 25);
    this.most = Math.max(this.most, this.quick);
    this.at = along;
    const { part } = this;
    const what = this.way.to({ from, at: along, sec, speed: this.quick });
    if (this.part !== part) this.at = this.quick = 0; // another way for the hand to go
    if (this.way.k < 1 - 1e-9) return what;
    this.way.k = 1;
    return 'done';
  }
}

const bump = (t: number, from: number, sec: number): number => Math.sin(Math.min(1, Math.max(0, t - from) / sec) * Math.PI);
/** From `a` to `b`, beginning at `t0`, so many reaches a second. */
const glide = (t: number, t0: number, a: number, b: number, quick: number): number => a + Math.sign(b - a) * Math.min(Math.abs(b - a), Math.max(0, t - t0) * quick);

/** The same done by itself, `t` s after this part of it began: where the hand is. */
export function byItself(part: Part, t: number): number {
  switch (part) {
    case 'saw': return Math.sin(t * 8.5) * 0.95;
    case 'pump': return -bump(t, 0.12, 0.42) * 0.95;
    case 'magnifier': return Math.min(1, t * 2.6);
    case 'tea': return Math.min(1, t * 1.6);
    case 'matches': return t < 0.45 ? glide(t, 0, 0, -0.5, 1.5) : glide(t, 0.45, -0.5, 0.7, 9);
    case 'flame': return glide(t, 0.35, 0, -0.9, 1.7);
    case 'cuffs': { // up, wait, down; and once more
      const again = t >= 0.8;
      const u = again ? t - 0.8 : t;
      return u < 0.5 ? glide(u, 0, again ? -0.5 : 0, 0.55, 3) : glide(u, 0.5, 0.55, -0.5, 10.5);
    }
    case 'coin': return t < 0.4 ? glide(t, 0, 0, -0.2, 0.5) : glide(t, 0.4, -0.2, 1, 8);
    case 'card': return (1 - Math.cos(Math.min(1, Math.max(0, t - 0.15) / 1.7) * 2 * Math.PI)) / 2;
    case 'glove': return t < 0.72 ? bump(t, 0.12, 0.6) * 0.95 : -Math.min(0.2, (t - 0.72) * 4);
    case 'remedy': return Math.sin(t * 13) * 0.8;
    case 'bell': return Math.sin(t * 7) * 0.85;
    case 'mirror': case 'cracker': return -Math.min(0.95, Math.max(0, t - 0.25) * 1.7);
    case 'driver': { // to the right, and back for the next turn
      const u = (t % 0.62) / 0.62;
      return u < 0.62 ? -0.75 + 1.5 * (u / 0.62) : 0.75 - 1.5 * ((u - 0.62) / 0.38);
    }
    case 'shaker': return Math.sin(t * 13) * 0.8;
    case 'spare': return Math.max(0, Math.min(1, (t - 0.35) * 1.35));
    case 'oil': return Math.min(1, t * 1.3);
    case 'dice': return t < 0.95 ? Math.sin(t * 26) * 0.16 - 0.15 * Math.min(1, t * 4) : glide(t, 0.95, -0.15, 1, 8);
    case 'bag': return glide(t, 0.35, 0, 1, 0.9);
    case 'carbon': return Math.sin(t * 8) * 0.9;
    case 'chili': return t < 0.5 ? glide(t, 0, 0, -0.35, 0.7) : glide(t, 0.5, -0.35, 1, 8);
    case 'doll': return t < 0.1 ? 0 : 1;
    case 'chalk': return Math.sin(t * 9) * 0.7;
  }
}
