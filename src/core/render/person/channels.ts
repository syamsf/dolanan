import { mix, smooth } from './clay.ts';

/**
 * A pose, as numbers that can be blended. In the person's own space, m and rad: ahead is -z and right is +x; a turn is + to the left, a
 * bend + ahead, a tilt + to the left. Names go by part: h hips, c chest, n head, r and l the hands, R and L the feet.
 */
export const STAND = {
  /** The hips' place from where they are when standing, and their turn, bend and tilt; then those of the chest, and of the head against the chest. */
  hx: 0, hy: 0, hz: 0, hyaw: 0, hbend: 0, htilt: 0, cyaw: 0, cbend: 0.02, ctilt: 0, nyaw: 0, nbend: 0, ntilt: 0,
  /** The wrists, where they would be if the chest were upright, and the way the elbows go. */
  rx: 0.262, ry: 0.885, rz: -0.05, rex: 0.55, rey: -0.3, rez: 1,
  lx: -0.262, ly: 0.885, lz: -0.05, lex: -0.55, ley: -0.3, lez: 1,
  /** How closed the hands are, 0..1. */
  rg: 0.3, lg: 0.3,
  /** The feet: place, how high, turn, and heel up (+) or toes up (-). */
  Rx: 0.12, Rz: 0.01, Ry: 0, Rw: -0.2, Rh: 0, Lx: -0.12, Lz: -0.01, Ly: 0, Lw: 0.2, Lh: 0,
  shrug: 0,
  /** The face: mouth, how open the eyes are and how much they smile, focus, lower lid, brows, sadness, and where it looks (right, up), -1..1. */
  smile: 0.55, open: 0, eye: 1, arc: 0, focus: 0, low: 0, brow: 0, sad: 0, gx: 0, gy: 0,
  /** How much a hand has hold of what the other one holds: the string, or the second place on the sword. */
  hook: 0,
};
export type Channels = typeof STAND;
export type Part = Partial<Channels>;
export const CHANNELS = Object.keys(STAND) as (keyof Channels)[];

/** `k` of the way from `a` to `b`. */
export function between(a: Channels, b: Channels, k: number): Channels {
  const out = { ...a };
  for (const n of CHANNELS) out[n] = mix(a[n], b[n], k);
  return out;
}

/** How long a change of pose takes to get going, s. */
const START_SEC = 0.12;
/** From one pose to the next: most of the way quickly, but not from standing still at once. */
export class Change {
  private to: unknown = undefined;
  private since = START_SEC;

  /** The part of what is left that is done in `dt`, at `rate` a second. `to`: which pose it is. */
  step(to: unknown, rate: number, dt: number): number {
    this.since = this.to === undefined || to === this.to ? this.since + dt : dt;
    this.to = to;
    return 1 - Math.exp(-rate * dt * Math.min(1, this.since / START_SEC));
  }
}

const BLINK = { every: 3.4, sec: 0.16, again: 1.9 } as const;
/** How far shut the eyes are at that time, 0..1. */
function blink(t: number): number {
  const b = t % BLINK.every;
  const one = (from: number, sec: number): number => (b > from && b < from + sec ? Math.sin(((b - from) / sec) * Math.PI) : 0);
  return Math.max(one(0, BLINK.sec), one(BLINK.again, 0.13));
}
/** A number that stays a while and then goes to another one, -1..1. */
function wander(t: number, every: number, seed: number): number {
  const n = Math.floor(t / every);
  const at = (i: number): number => { const s = Math.sin(i * 127.1 + seed * 311.7) * 43758.5; return (s - Math.floor(s)) * 2 - 1; };
  return mix(at(n), at(n + 1), smooth(0.86, 1, t / every - n));
}

/** Breathing, a slow shift of weight, a wandering look and blinks, on top of any pose. `calm`: how much of it, 0..1; one always breathes and blinks. */
export function alive(p: Channels, t: number, calm: number, seed = 0): Channels {
  const o = { ...p };
  const sway = Math.sin(t * 0.85 + seed) * calm;
  const breath = Math.sin(t * 1.9 + seed);
  o.hx += sway * 0.022;
  o.hy -= Math.abs(sway) * 0.003;
  o.htilt += sway * 0.035;
  o.ctilt -= sway * 0.03;
  o.ntilt += sway * 0.02;
  o.cbend -= breath * 0.012;
  o.nbend += breath * 0.008;
  o.shrug += breath * 0.006 + 0.004;
  o.ry += breath * 0.003;
  o.ly += breath * 0.003;
  const [side, up] = [wander(t, 1.7, seed + 0.3), wander(t, 2.3, seed + 0.7)];
  o.gx += side * 0.6 * calm;
  o.gy += up * 0.25 * calm;
  o.nyaw -= side * 0.16 * calm;
  o.nbend += up * 0.04 * calm;
  o.eye *= 1 - blink(t + seed * 1.3);
  return o;
}
