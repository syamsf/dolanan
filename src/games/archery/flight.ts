import { v3, type Vec3 } from '../../core/vec.ts';

/**
 * How an arrow flies. The archer's eye is `EYE` m over the origin and the targets are at -z. It is all a formula of the
 * time since the arrow left, so a shot is settled as it leaves and is the same at any frame rate.
 */
export const EYE = 1.6;
export const FULL_SPEED = 50;
/** The part of the full speed that an arrow would have without any pull. */
const SLOWEST = 0.35;
/** Gentler than on earth, m/s², so that the drop can be learned. */
export const GRAVITY = 7;
/** How much each m/s of wind pushes, m/s². */
export const PUSH = 0.35;
/** With a full pull in calm air an arrow is where the sight is at this distance, m. */
const TRUE_AT = 15;
/** So the arrow leaves this much higher than the sight points, rad. */
const LIFT = (GRAVITY * TRUE_AT) / (2 * FULL_SPEED ** 2);
/** The bank behind the targets: from here, that steep, and as long as this. */
export const BANK = { from: 52, rise: 0.42, deep: 15 } as const;
/** Nobody waits longer for an arrow to come down, s. */
const FLY_MOST = 3;
const TICK = 1 / 240;
const RAD = Math.PI / 180;

/** Degrees, + = right and up. */
export interface Aim { yaw: number; pitch: number }
/** `pull`: 0..1. `wind`: m/s, + = to the right. */
export interface Arrow { aim: Aim; pull: number; wind: number }

function start({ aim, pull }: Arrow): Vec3 {
  const v = FULL_SPEED * (SLOWEST + (1 - SLOWEST) * Math.min(1, Math.max(0, pull)));
  const up = aim.pitch * RAD + LIFT;
  return v3(v * Math.cos(up) * Math.sin(aim.yaw * RAD), v * Math.sin(up), -v * Math.cos(up) * Math.cos(aim.yaw * RAD));
}

/** Where the arrow is `t` s after it left. */
export function placeAt(a: Arrow, t: number): Vec3 {
  const v = start(a);
  return v3(v.x * t + (PUSH * a.wind * t * t) / 2, EYE + v.y * t - (GRAVITY * t * t) / 2, v.z * t);
}

/** Its velocity then, m/s. */
export function wayAt(a: Arrow, t: number): Vec3 {
  const v = start(a);
  return v3(v.x + PUSH * a.wind * t, v.y - GRAVITY * t, v.z);
}

export const ground = (z: number): number => Math.max(0, (-z - BANK.from) * BANK.rise);

/** Where and when it is `dist` m away in the direction `yaw`, degrees; null when it does not get there. */
export function reach(a: Arrow, yaw: number, dist: number): { t: number; pos: Vec3 } | null {
  // On its way there the wind only pushes a little, so this closes in fast.
  const [x, z] = [Math.sin(yaw * RAD), -Math.cos(yaw * RAD)];
  let t = dist / FULL_SPEED;
  for (let i = 0; i < 12; i++) {
    const [p, v] = [placeAt(a, t), wayAt(a, t)];
    const speed = v.x * x + v.z * z;
    if (speed <= 1) return null; // away from it, or nearly straight up
    t += (dist - (p.x * x + p.z * z)) / speed;
  }
  const pos = placeAt(a, t);
  return t > 0 && pos.y > ground(pos.z) ? { t, pos } : null;
}

/** Where and when it comes down if nothing is in its way, or where it is when that takes too long. */
export function landing(a: Arrow): { t: number; pos: Vec3 } {
  for (let t = TICK; ; t += TICK) {
    const pos = placeAt(a, t);
    const floor = ground(pos.z);
    if (pos.y <= floor) return { t, pos: v3(pos.x, floor, pos.z) };
    if (t >= FLY_MOST) return { t, pos };
  }
}
