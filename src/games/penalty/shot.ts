import type { Rng } from '../../core/rng.ts';
import type { Vec3 } from '../../core/vec.ts';
import { KEEPER_Z, LINE, P, type Level } from './rules.ts';

/** A point on the plane of the goal, m. */
export interface Spot { x: number; y: number }
export interface Ball {
  p: Vec3;
  v: Vec3;
  /** has hit the wood, the keeper, the net */
  wood: boolean;
  hand: boolean;
  net: boolean;
  /** how it is bent through the air, to the right, m/s2 */
  bend: number;
  /** over the line between the posts; and past the line of the goal, wherever */
  in: boolean;
  past: boolean;
}
export interface Hit { is: 'wood' | 'hand' | 'body' | 'net' | 'grass' | 'catch'; at: Vec3; k: number }
/** The keeper as the ball meets them: from the feet over the hips to the hands. */
export interface Body { hands: Vec3; hips: Vec3; feet: Vec3 }
/** A dive: from where, to where the hands get, when it began after the kick, s, how long it takes, and to which side. */
export interface Dive { from: number; x: number; y: number; at: number; sec: number; side: -1 | 0 | 1 }

const length = (a: Vec3): number => Math.hypot(a.x, a.y, a.z);
const clamp = (x: number, a = 0, b = 1): number => Math.min(b, Math.max(a, x));
const smooth = (x: number): number => { const k = clamp(x); return k * k * (3 - 2 * k); };
/** Three dice: about 0, seldom over 1. */
export const spreadOf = (rng: Rng): number => (rng() + rng() + rng() - 1.5) * 1.15;
/** How high the hands of a keeper are who stands, m. */
const CHEST = 1.05;

export const ballAt = (): Ball => ({ p: { x: 0, y: P.r, z: 0 }, v: { x: 0, y: 0, z: 0 }, wood: false, hand: false, net: false, bend: 0, in: false, past: false });

export function diveTo(from: number, x: number, y: number, at: number, push: number = P.push, quick: number = P.quick): Dive {
  const dx = x - from;
  const k = Math.min(1, P.reach / Math.max(0.01, Math.hypot(dx, y - CHEST)));
  const to = { x: from + dx * k, y: clamp(CHEST + (y - CHEST) * k, 0.2, 2.5) };
  return { from, ...to, at, sec: push + Math.max(0, Math.hypot(to.x - from, to.y - CHEST) - 0.45) / quick, side: Math.abs(dx) < 0.45 ? 0 : dx < 0 ? -1 : 1 };
}
/** Where the keeper is, `t` s after the kick; without a dive they stand at `x`. */
export function bodyAt(d: Dive | null, x: number, t: number): Body {
  const z = KEEPER_Z;
  if (!d || t <= d.at) { const at = d ? d.from : x; return { hands: { x: at, y: CHEST, z: z + 0.3 }, hips: { x: at, y: 0.8, z }, feet: { x: at, y: 0.05, z } }; }
  const q = clamp((t - d.at - 0.05) / Math.max(0.05, d.sec - 0.05));
  const e = smooth(q) * 0.45 + q * 0.55;
  const hands = { x: d.from + (d.x - d.from) * e, y: CHEST + (d.y - CHEST) * e };
  if (d.side === 0) return { hands: { ...hands, z: z + 0.3 }, hips: { x: d.from + (d.x - d.from) * 0.4 * e, y: 0.8 + Math.max(0, hands.y - 1.6) * 0.6, z }, feet: { x: d.from, y: 0.05, z } };
  // Stretched out along the way they fly: the hips are an arm's length behind the hands.
  const [lx, ly] = [d.x - d.from, d.y - 0.5];
  const l = Math.hypot(lx, ly) || 1;
  const [ux, uy] = [lx / l, ly / l];
  const hips = { x: hands.x - ux * e, y: Math.max(0.25, 0.8 + (hands.y - uy - 0.8) * e), z };
  return { hands: { ...hands, z: z + 0.12 }, hips, feet: { x: hips.x - ux * 0.75 * e, y: Math.max(0.1, hips.y - 0.75 + 0.6 * e), z } };
}

function nearest(p: Vec3, a: Vec3, b: Vec3): Vec3 {
  const d = { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z };
  const k = clamp(((p.x - a.x) * d.x + (p.y - a.y) * d.y + (p.z - a.z) * d.z) / (d.x ** 2 + d.y ** 2 + d.z ** 2 || 1));
  return { x: a.x + d.x * k, y: a.y + d.y * k, z: a.z + d.z * k };
}
/** Off something round: `c` is the nearest point in it, `R` how thick it is. How hard it was hit, or 0. */
function off(b: Ball, c: Vec3, R: number, bounce: number): number {
  const n = { x: b.p.x - c.x, y: b.p.y - c.y, z: b.p.z - c.z };
  const d = length(n);
  if (d >= R + P.r || d < 1e-6) return 0;
  const lap = (R + P.r - d) / d;
  b.p.x += n.x * lap; b.p.y += n.y * lap; b.p.z += n.z * lap;
  const into = (b.v.x * n.x + b.v.y * n.y + b.v.z * n.z) / d;
  if (into >= 0) return 0;
  const back = ((1 + bounce) * into) / d;
  b.v.x -= back * n.x; b.v.y -= back * n.y; b.v.z -= back * n.z;
  return -into;
}
/** Through the air, and off the grass: how hard it met that, or 0. */
function falls(b: Ball, h: number): number {
  const a = P.air * length(b.v);
  if (b.bend && !b.hand && !b.wood && !b.past) b.v.x += b.bend * h;
  b.v.x -= a * b.v.x * h; b.v.z -= a * b.v.z * h; b.v.y -= (P.g + a * b.v.y) * h;
  b.p.x += b.v.x * h; b.p.y += b.v.y * h; b.p.z += b.v.z * h;
  if (b.p.y >= P.r) return 0;
  b.p.y = P.r;
  const k = -b.v.y;
  const hard = k > 0.5;
  b.v.y = hard ? k * P.grass : 0;
  const slow = hard ? 0.86 : 1 - 1.1 * h;
  b.v.x *= slow; b.v.z *= slow;
  return hard ? k : 0;
}
/** The ball goes on. `keeper`: null once they are done with it. */
export function fly(b: Ball, dt: number, keeper: Body | null): Hit[] {
  const out: Hit[] = [];
  const tell = (is: Hit['is'], k: number): void => { out.push({ is, at: { ...b.p }, k }); };
  const n = Math.max(1, Math.ceil((length(b.v) * dt) / 0.05));
  const h = dt / n;
  for (let i = 0; i < n; i++) {
    const grass = falls(b, h);
    if (grass) tell('grass', grass);
    for (const c of [{ x: -P.post, y: clamp(b.p.y, 0, P.bar), z: LINE }, { x: P.post, y: clamp(b.p.y, 0, P.bar), z: LINE }, { x: clamp(b.p.x, -P.post, P.post), y: P.bar, z: LINE }]) {
      const k = off(b, c, P.tube, P.wood);
      if (k > 0) { b.wood = true; tell('wood', k); }
    }
    if (keeper && !b.in) {
      const speed = length(b.v);
      if (!b.hand && speed < P.catches && Math.hypot(b.p.x - keeper.hands.x, b.p.y - keeper.hands.y, b.p.z - keeper.hands.z) < 0.27) {
        b.hand = true;
        tell('catch', speed);
        b.v = { x: 0, y: 0, z: 0 };
        return out;
      }
      const c = nearest(b.p, keeper.hands, keeper.hips);
      const arm = Math.hypot(c.x - keeper.hands.x, c.y - keeper.hands.y) < 0.35;
      const k = off(b, c, arm ? 0.15 : 0.19, arm ? 0.25 : 0.3) || off(b, nearest(b.p, keeper.hips, keeper.feet), 0.14, 0.35);
      if (k > 0) { b.hand = true; tell(arm ? 'hand' : 'body', k); }
    }
    if (!b.past && b.p.z < LINE - P.r) {
      b.past = true;
      b.in = Math.abs(b.p.x) < P.post && b.p.y < P.bar;
    }
    if (b.in) inNet(b, () => tell('net', length(b.v)));
  }
  return out;
}
/** The net gives, and holds it. */
function inNet(b: Ball, first: () => void): void {
  const slows = (): void => {
    if (!b.net) { b.net = true; first(); }
    b.v.x *= 0.35; b.v.y *= 0.5; b.v.z *= 0.3;
  };
  const [back, side, top] = [LINE - P.deep + P.r, P.post - P.r, P.bar - P.r];
  if (b.p.z < back) { b.p.z = back; b.v.z = Math.abs(b.v.z) * 0.15; slows(); }
  if (Math.abs(b.p.x) > side) { b.p.x = Math.sign(b.p.x) * side; b.v.x *= -0.2; slows(); }
  if (b.p.y > top) { b.p.y = top; b.v.y = -Math.abs(b.v.y) * 0.2; slows(); }
}

/** Where, and after how long, a ball that nobody touches gets to that z; null if it never does. */
export function crosses(b: Ball, z: number): (Spot & { t: number }) | null {
  const q: Ball = { ...b, p: { ...b.p }, v: { ...b.v } };
  const h = 1 / 120;
  for (let t = 0; t < 3; t += h) {
    const was = { ...q.p };
    falls(q, h);
    if (q.p.z > z) continue;
    const k = (was.z - z) / (was.z - q.p.z);
    return { x: was.x + (q.p.x - was.x) * k, y: was.y + (q.p.y - was.y) * k, t: t + h * k };
  }
  return null;
}
export const speedOf = (power: number): number => P.soft + (P.hard - P.soft) * clamp(power);
/** How a shot of that power has to leave to come to (x, y) at the line. */
export function aimed(x: number, y: number, power: number): Vec3 {
  const s = speedOf(power);
  let [tx, ty, v]: [number, number, Vec3] = [x, y, { x: 0, y: 0, z: -s }];
  for (let i = 0; i < 9; i++) {
    const d = { x: tx, y: ty - P.r, z: LINE };
    const l = length(d);
    v = { x: (d.x / l) * s, y: (d.y / l) * s, z: (d.z / l) * s };
    const c = crosses({ ...ballAt(), v: { ...v } }, LINE);
    if (!c) break;
    tx += x - c.x;
    ty += Math.min(3, y - c.y);
  }
  return v;
}
/** Bent after it was kicked, to a side and so much, 0..1: it goes round whoever keeps, and never past the post by that alone. Whether there was still time for it. */
export function bends(b: Ball, side: number, k: number): boolean {
  const c = crosses({ ...b, bend: 0 }, LINE);
  if (!c || c.t < P.late || b.hand || b.wood || b.past) return false;
  const to = c.x + Math.sign(side) * (P.bend[0] + (P.bend[1] - P.bend[0]) * clamp(k));
  const most = P.post - P.inside;
  // One that would go wide may come back in; one that goes in stays in.
  const x = Math.abs(c.x) < most || Math.sign(to - c.x) === Math.sign(c.x) ? Math.sign(to) * Math.min(Math.abs(to), Math.max(most, Math.abs(c.x))) : to;
  b.bend = (2 * (x - c.x)) / (c.t * c.t);
  return true;
}
/** How far off it may go, m. `held`: for how long the leg was held back, s. */
export const spread = (power: number, held: number): number => P.off + (P.wild * Math.max(0, power - P.from)) / (1 - P.from) + 0.3 * Math.max(0, held - P.shaky);
/** A person's shot. */
export function shoot(b: Ball, at: Spot, power: number, held: number, rng: Rng): void {
  const s = spread(power, held);
  b.v = aimed(at.x + spreadOf(rng) * s, Math.max(0.05, at.y + spreadOf(rng) * s * 0.8 + 2.5 * Math.max(0, power - 0.9) * s), power);
}

/** Who has won after these kicks, `each` of them at first, or null. Side 0 shoots first. */
export function decided(kicks: readonly [readonly boolean[], readonly boolean[]], each: number): 0 | 1 | null {
  const [a, b] = kicks;
  const [ga, gb] = kicks.map((k) => k.filter(Boolean).length) as [number, number];
  if (a.length < each || b.length < each) return ga > gb + (each - b.length) ? 0 : gb > ga + (each - a.length) ? 1 : null;
  return a.length !== b.length || ga === gb ? null : ga > gb ? 0 : 1;
}

/** Where the computer's keeper goes, for where it has seen the shooter look. */
export function theirDive(lv: Level, seen: Spot, rng: Rng): Spot {
  if (rng() < lv.trust) return { x: seen.x + spreadOf(rng) * lv.blur, y: Math.max(0.2, seen.y + spreadOf(rng) * lv.blur) };
  return { x: (rng() < 0.5 ? -1 : 1) * (1.5 + rng() * 0.9), y: 0.3 + rng() * 1.5 };
}
export interface Plan { look: Spot; to: Spot; power: number; /** bent to that side; 0: straight */ bend: number }
/** The computer's kick: where it looks first, where it shoots, how hard. */
export function theirs(lv: Level, rng: Rng): Plan {
  const side = rng() < 0.5 ? -1 : 1;
  const x = rng() < 0.12 ? spreadOf(rng) * 0.3 : side * (0.9 + (P.post - 1.25) * lv.corner * (0.75 + 0.35 * rng()));
  const y = rng() < 0.55 ? 0.3 + rng() * 0.4 : 1.1 + rng() * 0.8;
  const feint = rng() < lv.feint;
  return { look: { x: (feint ? -1 : 1) * x + spreadOf(rng) * 0.2, y: y + spreadOf(rng) * 0.2 }, to: { x, y }, power: lv.power[0] + (lv.power[1] - lv.power[0]) * rng(), bend: rng() < lv.bends ? (rng() < 0.5 ? -1 : 1) : 0 };
}
