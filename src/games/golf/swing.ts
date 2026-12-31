import type { BladeInput } from '../../core/game.ts';
import type { Vec3 } from '../../core/vec.ts';
import { HAND } from './rules.ts';

const dot = (a: Vec3, b: Vec3): number => a.x * b.x + a.y * b.y + a.z * b.z;
const angle = (a: Vec3, b: Vec3): number => Math.acos(Math.min(1, Math.max(-1, dot(a, b))));
const unit = (v: Vec3): Vec3 => { const l = Math.hypot(v.x, v.y, v.z) || 1; return { x: v.x / l, y: v.y / l, z: v.z / l }; };
const minus = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
/** How quickly the place where a hand rests follows it, s. */
const FOLLOWS = 0.8;
/** Slower than this, deg/s, it is held still. After so long the player stands at the ball, s; and a club held back for so long is where the hand rests now. */
const STILL = 45;
const STANDS = 0.25;
const FORGETS = 2.5;
/** A putt is a slower move. */
const PUTT = 0.42;

/**
 * A phone as a club, however it is held: with its top to the ground as a real one, or to the screen. Every turn about the upright aims; to swing back is to go
 * away from where the hand rested, by as much as the ball is to be hit; and to come back quickly is the swing.
 */
export class SwingHand {
  private rest: Vec3 | null = null;
  private now: { way: Vec3; speed: number; round: number } | null = null;
  private top: { k: number; way: Vec3 } | null = null;
  /** The nearest it came to the ball on its way back. */
  private low = 0;
  /** They stand at the ball, and since when it is held still. */
  private ready = false;
  private still = 0;
  /** The swing goes back. */
  get pulled(): boolean { return this.top !== null; }
  /** It points where it rested: a push is meant as one, and is no part of a swing. */
  get rests(): boolean { return this.ready && !this.top && this.rest !== null && this.now !== null && angle(this.now.way, this.rest) < HAND.begins * 0.6; }
  /** How far back it is, 0..1. */
  get back(): number { return this.top ? Math.min(1, Math.max(0, (this.top.k - HAND.begins) / (HAND.full - HAND.begins))) : 0; }

  /** A swing, if this was one. `bend`: how crooked, -1..1. */
  feed(i: BladeInput, putts: boolean): { back: number; bend: number; ageSec: number } | null {
    const slower = putts ? PUTT : 1;
    this.now = { way: i.way, speed: i.speed, round: i.spin.y };
    if (!this.ready) this.rest = i.way;
    this.rest ??= i.way;
    const k = angle(i.way, this.rest);
    if (!this.top) {
      if (k > HAND.begins) this.top = { k, way: i.way };
      return null;
    }
    if (i.speed < HAND.calm * slower || k >= this.top.k) { this.top = { k, way: i.way }; this.low = k; }
    // A crooked swing goes past the ball: then it is where it was nearest.
    const passed = k > this.low + 0.04 && this.low < this.top.k * 0.8;
    this.low = Math.min(this.low, k);
    if (k < HAND.begins * 0.6 && i.speed < HAND.quick * slower) { // let down again
      this.top = null;
      return null;
    }
    if (i.speed < HAND.quick * slower || (k > this.top.k * 0.45 && !passed)) return null;
    const out = { back: this.back, bend: this.crooked(i.way), ageSec: i.ageSec };
    this.reset();
    return out;
  }
  /** How far beside the way it went back it comes down, a little of which is nothing. */
  private crooked(way: Vec3): number {
    const rest = this.rest!;
    const along = unit(minus(this.top!.way, rest));
    const off = minus(way, rest);
    const beside = minus(off, { x: along.x * dot(off, along), y: along.y * dot(off, along), z: along.z * dot(off, along) });
    const l = Math.hypot(beside.x, beside.y, beside.z);
    const side = Math.sign(beside.x || beside.y || 1);
    return side * Math.min(0.6, Math.max(0, (l - 0.25) / 0.6));
  }

  /** Once a picture: how far it was turned to aim, rad, + to the right. */
  aims(dt: number): number {
    const { now, rest } = this;
    if (!now || !rest) return 0;
    this.still = now.speed < STILL ? this.still + dt : 0;
    this.ready ||= this.still >= STANDS;
    if (this.top && this.still > FORGETS) { this.rest = now.way; this.top = null; }
    if (this.top || !this.ready) return 0;
    if (now.speed < HAND.calm) {
      const k = 1 - Math.exp(-dt / FOLLOWS);
      this.rest = unit({ x: rest.x + (now.way.x - rest.x) * k, y: rest.y + (now.way.y - rest.y) * k, z: rest.z + (now.way.z - rest.z) * k });
    }
    return Math.abs(now.round) < HAND.still || Math.abs(now.round) > 3 ? 0 : -now.round * HAND.gain * dt;
  }
  reset(): void { this.rest = this.top = this.now = null; this.ready = false; this.still = 0; }
}
