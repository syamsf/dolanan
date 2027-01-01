import { Vector3 } from 'three';
import type { PhoneMsg } from '../shared/protocol.ts';
import type { SwordInput } from './game.ts';
import { v3 } from './vec.ts';

type Quat = readonly [w: number, x: number, y: number, z: number];
type Reading = Extract<PhoneMsg, { type: 'blade' }>;

/** Fitted to the recordings of 2026-12-24 and 25: some 160 swings and 12 stabs. Speeds in deg/s, angles in degrees, times in ms. */
export const SWORD_HAND = {
  /** A move begins and ends at these speeds. */
  start: 200, end: 110,
  /** A swing is at least this fast, and counts after this much of its way; a little sooner if it is slowing down. */
  least: 270, way: 55, wayEnding: 40,
  /** In a game of quick moves (`lifts`) a swing is quicker than the wind-up before it and the way back after it: people swung at 600 to 1000 there, and wound up and
   * came back at 280 to 350 (2026-12-31). And a move back within so long, at less than this part of the last one, is only that. */
  quick: 400, back: 600, backPart: 0.5,
  /** Where slower moves count as well (Game.moves.quick), the way back after one is told by this part of it. */
  slowBack: 0.85,
  /** Some wind up quicker than that, at 400 to 440: a swing the other way that is so many times as quick as the last one was what they meant, however soon it comes. */
  meant: 1.4,
  /** No two swings within this. */
  rest: 350,
  /** A move upwards only lifts the sword, unless it passes in front of the opponent: this near to it, and so much nearer than where it began. */
  front: 68, nearer: 20,
  /** Speeds of the weakest and the strongest hit. Once someone knows the game they swing at 380 to 840, half of it over 650 (2026-12-25). */
  weak: 230, strong: 900,
  /** A stab: pushed along the blade to this speed, up to that for the strongest, m/s, while turning no faster than this. The push is forgotten in so
   * long. It counts at its quickest, or this long after it began. */
  stab: 0.75, stabMost: 1.6, stabTurn: 350, forget: 350, stabWait: 70, stabRest: 800, stabOff: 65,
  /** How far a push came down is told from this long before, ms. */
  dipFor: 200,
  /** A stab goes straight at the opponent: go this much towards its direction, at most so far. */
  learn: 0.5, learnMost: 20,
  /** The salute: slower than `still` for so long, and pointing no further down than this. */
  still: 40, stillFor: 500, down: -35,
} as const;
const T = SWORD_HAND;
/** After a break this long no move goes on; after this long the phone may have forgotten which way it was turned. */
const BREAK = 300;
const LOST = 3000;
/** Readings kept for the log, one for each message. */
const TRACE = 50;
const DEG = 180 / Math.PI;
const FORWARD = new Vector3(0, 0, -1);

/** What is to be known about a move, for tuning. `why`: it did not count. `trace`: ms before it, the turn (w x y z), and the six numbers of the last reading. */
export interface MoveFacts { t: number; move: 'cut' | 'stab' | 'none'; why?: 'soon' | 'raised' | 'small'; speed: number; way?: number; x?: number; y?: number; yaw?: number; trace: number[][] }

interface Sample { t: number; blade: Vector3; speed: number }
interface Swing { from: Sample; peak: number; dir: Vector3; /** it began as a lift */ up: boolean; done: 'cut' | 'soon' | null; /** it came too soon after the last one, unless it turns out to be the one that was meant */ soon?: true }

const turn = ([w, x, y, z]: Quat, v: Vector3): Vector3 => {
  const u = new Vector3(x, y, z);
  const c = u.clone().cross(v).multiplyScalar(2);
  return v.clone().addScaledVector(c, w).add(u.cross(c));
};
const between = (a: Vector3, b: Vector3): number => Math.acos(Math.max(-1, Math.min(1, a.dot(b)))) * DEG;
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const round = (v: number, by: number): number => Math.round(v * by) / by;

/** Where the phone points, seen from above, rad. Held upright, like a sword on guard, its top points nowhere: then it is the way its back faces. */
function headingOf(q: Quat, top: Vector3): number {
  const back = turn(q, new Vector3(0, 0, -1));
  const v = Math.abs(top.z) < 0.8 || Math.hypot(back.x, back.y) < 0.3 ? top : back.multiplyScalar(Math.sign(top.z));
  return Math.atan2(v.x, v.y);
}

/** How far its right side and its top are lower than they would be if it lay flat, degrees. */
function liesOf(q: Quat): { x: number; y: number } {
  const down = (v: Vector3): number => -Math.asin(clamp(turn(q, v).z, -1, 1)) * DEG;
  return { x: down(new Vector3(1, 0, 0)), y: down(new Vector3(0, 1, 0)) };
}

/** The way from blade `a` to `b`, seen along the middle of it, so it does not matter where the opponent is: to the right and up. */
function wayOf(a: Vector3, b: Vector3): { x: number; y: number } {
  const m = a.clone().add(b).normalize();
  const right = m.clone().cross(new Vector3(0, 1, 0)).normalize();
  const d = b.clone().sub(a);
  return { x: d.dot(right), y: d.dot(right.clone().cross(m)) };
}

/** The phone as a sword: its top edge is the blade. As its player sees it: right +x, up +y, towards the opponent -z. */
export class SwordHand {
  private samples: Sample[] = [];
  private trace: number[][] = [];
  private lastT = -Infinity;
  /** Compass heading of the opponent, rad; null until the phone has said anything. */
  private ahead: number | null = null;
  private last: { q: Quat; top: Vector3 } | null = null;
  private salute = false;
  private aimed = false;
  /** Where the opponent is was only guessed from how the phone was held when it began to speak, or did so again, and no salute has come since. */
  private guess = false;
  /** Since when it is held still, and whether by a hand: on a table nothing moves at all. */
  private calm = { since: 0, hand: false };
  private swing: Swing | null = null;
  private struckAt = -Infinity;
  /** The last swing: the way back from it is none. */
  private lastCut: { t: number; speed: number; x: number; y: number } | null = null;
  private stabAt = -Infinity;
  /** How fast it is pushed along the blade, m/s, and the quickest turn of late. */
  private pushed = 0;
  private turned = 0;
  private stab: { from: number; most: number } | null = null;
  private moves: MoveFacts[] = [];

  private readonly lifts: boolean;
  private readonly quick: number;
  private readonly pushMost: number;
  private readonly backPart: number;
  /** `quick`: how quick a move has to be, deg/s, in a game that is not about a sword; there a move upwards counts wherever it goes. `pushMost`: the speed of the strongest push, m/s. */
  constructor(quick: number | null = null, pushMost: number = T.stabMost) {
    this.pushMost = pushMost;
    this.lifts = quick !== null;
    this.quick = quick ?? T.least;
    this.backPart = quick !== null && quick < T.quick ? T.slowBack : T.backPart;
  }

  /** While a round is about to begin, whoever holds the sword still shows where the opponent is. */
  saluting(on: boolean): void {
    if (on && !this.salute) this.aimed = false;
    if (on !== this.salute) this.calm.since = this.lastT;
    if (!on && this.salute) this.guess = false; // whoever did not point it had the time to
    this.salute = on;
  }

  get guessed(): boolean { return this.guess; }

  /** The opponent is where the phone points now. */
  aimHere(): void {
    if (!this.last) return;
    this.aimed = true;
    this.guess = false;
    this.lookAt(headingOf(this.last.q, this.last.top));
  }

  /** The moves since the last time this was asked. */
  take(): MoveFacts[] {
    const all = this.moves;
    this.moves = [];
    return all;
  }

  /** What a message comes to: the sword as it is now, and with it a swing or a stab. */
  feed({ t, q, step, g }: Omit<Reading, 'type'>, ageSec: number): SwordInput[] {
    if (t <= this.lastT) return [];
    const top = turn(q, new Vector3(0, 1, 0));
    const gap = t - this.lastT;
    if (gap > BREAK) this.forget(t);
    if (gap > LOST || this.ahead === null) {
      this.ahead = headingOf(q, top);
      this.guess = true;
    }
    this.lastT = t;
    this.last = { q, top };

    for (let i = 0; i + 5 < g.length; i += 6) this.push(g[i]!, g[i + 2]!, g[i + 4]!, step);
    const [x, y, z, ...pull] = g.slice(-6) as [number, number, number, number, number, number];
    this.trace.push([t, ...q.map((v) => round(v, 1000)), x, y, z, ...pull]);
    if (this.trace.length > TRACE) this.trace.shift();
    // The turn about the blade itself moves nothing.
    const speed = Math.hypot(x, z);
    if (this.salute) this.lookOut(t, q, top, speed, x !== 0 || y !== 0 || z !== 0);

    const s: Sample = { t, blade: this.see(top), speed };
    const before = this.samples.findLast((p) => t - p.t >= 28) ?? this.samples[0];
    this.samples.push(s);
    if (this.samples.length > 60) this.samples.shift();
    const done = (before && this.follow(s, before, ageSec)) ?? this.stabbed(s, ageSec);
    const spin = this.see(turn(q, new Vector3(x, y, z))).divideScalar(DEG);
    return [
      { kind: 'blade', way: v3(s.blade.x, s.blade.y, s.blade.z), spin: v3(spin.x, spin.y, spin.z), speed, sweep: this.sweep(s), aimed: this.aimed, ageSec, lies: liesOf(q) },
      ...(done ? [done] : []),
    ];
  }

  private forget(t: number): void {
    this.samples = [];
    this.trace = [];
    this.swing = this.stab = null;
    this.pushed = this.turned = 0;
    this.calm = { since: t, hand: false };
  }

  private see(v: Vector3): Vector3 {
    const [s, c] = [Math.sin(this.ahead!), Math.cos(this.ahead!)];
    return new Vector3(v.x * c - v.y * s, v.z, -(v.x * s + v.y * c));
  }

  /** Everything seen until now was seen from the old direction. */
  private lookAt(heading: number): void {
    this.ahead = heading;
    this.samples = [];
    this.swing = null;
  }

  private lookOut(t: number, q: Quat, top: Vector3, speed: number, moves: boolean): void {
    if (speed > T.still || top.z < Math.sin(T.down / DEG)) this.calm = { since: t, hand: false };
    this.calm.hand ||= moves;
    if (t - this.calm.since < T.stillFor || !this.calm.hand) return;
    this.aimed = true;
    this.guess = false;
    this.ahead = headingOf(q, top);
  }

  private push(x: number, z: number, along: number, step: number): void {
    this.turned = Math.max(Math.hypot(x, z), this.turned * Math.exp(-step / 120));
    this.pushed = (this.pushed + (along / 100) * (step / 1000)) * Math.exp(-step / T.forget);
    if (this.turned > T.stabTurn) this.pushed = 0; // a swing pulls and pushes along the blade too
  }

  private stabbed(s: Sample, ageSec: number): SwordInput | null {
    const { t } = s;
    if (!this.stab) {
      if (this.pushed < T.stab || between(s.blade, FORWARD) > T.stabOff || t - this.stabAt < T.stabRest || t - this.struckAt < T.rest) return null;
      this.stab = { from: t, most: 0 };
    }
    const w = this.stab;
    w.most = Math.max(w.most, this.pushed);
    if (this.pushed >= w.most * 0.97 && w.most < this.pushMost && t - w.from < T.stabWait) return null;
    this.stab = null;
    this.stabAt = this.struckAt = t;
    const yaw = Math.atan2(s.blade.x, -s.blade.z) * DEG;
    this.ahead! += clamp(yaw * T.learn, -T.learnMost, T.learnMost) / DEG;
    this.note({ t, move: 'stab', speed: round(w.most, 100), yaw: Math.round(yaw) });
    const was = this.samples.findLast((p) => t - p.t >= T.dipFor) ?? this.samples[0];
    const dip = was ? (Math.asin(clamp(was.blade.y, -1, 1)) - Math.asin(clamp(s.blade.y, -1, 1))) * DEG : 0;
    return { kind: 'stab', strength: clamp((w.most - T.stab) / (this.pushMost - T.stab), 0.15, 1), ageSec, ...(this.lifts ? { dip: round(dip, 10) } : {}) };
  }

  private follow(s: Sample, before: Sample, ageSec: number): SwordInput | null {
    const dir = s.blade.clone().sub(before.blade).normalize();
    if (this.swing && (s.speed < T.end || dir.dot(this.swing.dir) < -0.2)) {
      this.ended(this.swing, before);
      this.swing = null;
    }
    if (!this.swing) {
      if (s.speed < T.start) return null;
      this.swing = { from: this.began(s, before), peak: 0, dir, up: false, done: null };
    }
    const w = this.swing;
    w.dir.lerp(dir, 0.3).normalize();
    w.peak = Math.max(w.peak, s.speed);
    const way = between(w.from.blade, s.blade);
    if (w.done || w.peak < this.quick || way < T.wayEnding || (way < T.way && s.speed > w.peak * 0.75)) return null;
    const { x, y } = wayOf(w.from.blade, s.blade);
    const l = this.lastCut;
    if (w.soon || s.t - this.struckAt < T.rest) {
      if (!this.lifts) w.done = 'soon';
      w.soon = true;
      if (!this.lifts || !l || x * l.x + y * l.y >= 0 || w.peak < l.speed * T.meant) return null;
    }
    if (this.lifts && l && s.t - l.t < T.back && w.peak < l.speed * this.backPart && x * l.x + y * l.y < 0) return null;
    w.up ||= y > Math.abs(x) * 1.2 && s.blade.y > 0.55;
    const off = between(s.blade, FORWARD);
    if (!this.lifts && w.up && (off > T.front || between(w.from.blade, FORWARD) - off < T.nearer)) return null;
    w.done = 'cut';
    this.struckAt = s.t;
    this.lastCut = { t: s.t, speed: w.peak, x, y };
    this.stab = null;
    this.note({ t: s.t, move: 'cut', speed: Math.round(w.peak), way: Math.round(way), x: round(x, 100), y: round(y, 100) });
    return { kind: 'cut', x, y, strength: clamp((w.peak - T.weak) / (T.strong - T.weak), 0, 1), ageSec };
  }

  /** Where the move that is quick by now began: at the end of the move before it, if that was just now. */
  private began(s: Sample, before: Sample): Sample {
    let from = before;
    for (const x of [...this.samples].reverse()) {
      if (x.t > from.t) continue;
      if (s.t - x.t > 215 || x.speed > from.speed + 40) break;
      from = x;
      if (x.speed < T.end) break;
    }
    return from;
  }

  private ended(w: Swing, s: Sample): void {
    if (w.done === 'cut') return;
    this.note({ t: s.t, move: 'none', why: w.soon ? 'soon' : w.done ?? (w.up ? 'raised' : 'small'), speed: Math.round(w.peak), way: Math.round(between(w.from.blade, s.blade)) });
  }

  private note(m: Omit<MoveFacts, 'trace'>): void {
    this.moves.push({ ...m, trace: this.lately(m.t) });
  }

  /** The last readings, by ms before `t`. */
  lately(t = this.lastT): number[][] {
    return this.trace.map(([at, ...rest]) => [Math.round(t - at!), ...rest]);
  }

  private sweep(s: Sample): { x: number; y: number } | null {
    const p = s.speed < T.start ? undefined : this.samples.findLast((x) => s.t - x.t >= 44);
    return p ? wayOf(p.blade, s.blade) : null;
  }
}
