import { v3, type Vec3 } from '../../core/vec.ts';
import { netHeightAt } from './court.ts';

export interface Shuttle {
  pos: Vec3;
  vel: Vec3;
  /** It flies its way this many times as fast; absent = 1. */
  pace?: number;
  /** It swerves: up to `size` to the right and then as far to the left, m, over `sec` of its way, of which `at` is behind it. Never changed, only replaced. */
  swerve?: { size: number; at: number; sec: number };
}

/** A real shuttle's fall: gravity, m/s², and its terminal velocity, m/s. */
const REAL = { g: 9.81, vt: 6.8 } as const;
/**
 * The game's is this much slower, on the very same paths, so that people have the time to answer: gravity goes down by
 * its square and the launch speeds (CAP in shots.ts) by itself. Every flight takes 1 / EASE = 1.195 times as long.
 */
export const EASE = Math.sqrt(0.7);

export const SHUTTLE = {
  g: REAL.g * EASE ** 2,
  /** Terminal velocity, m/s. */
  vt: REAL.vt * EASE,
  /** Quadratic drag coefficient: k * vt^2 = g. It is what the path depends on. */
  k: REAL.g / REAL.vt ** 2,
  /** Same step as the tennis physics (1/120). */
  dt: 1 / 120,
  /** Net tape depth: a crossing this close under the top clips the cord. */
  tape: 0.04,
} as const;

export type ShuttleEvent =
  | { type: 'net' }
  | { type: 'netCord' }
  | { type: 'floor'; pos: Vec3 };

/** Advance the shuttle by dt (mutates s); return events. */
export function stepShuttle(s: Shuttle, dt: number): ShuttleEvent[] {
  if (s.pace === undefined) return stepOnce(s, dt);
  // In steps no longer than any other's, so that the way stays the same.
  const n = Math.ceil(s.pace);
  const events: ShuttleEvent[] = [];
  for (let i = 0; i < n && !events.some((e) => e.type === 'floor'); i++) events.push(...stepOnce(s, (dt * s.pace) / n));
  return events;
}

const swerved = ({ size, sec }: NonNullable<Shuttle['swerve']>, at: number): number => (at >= sec ? 0 : size * Math.sin((2 * Math.PI * at) / sec));

/** One step of semi-implicit Euler. */
function stepOnce(s: Shuttle, dt: number): ShuttleEvent[] {
  const events: ShuttleEvent[] = [];
  const { pos, vel } = s;

  const speed = Math.hypot(vel.x, vel.y, vel.z);
  const drag = SHUTTLE.k * speed;
  vel.x -= drag * vel.x * dt;
  vel.y -= (SHUTTLE.g + drag * vel.y) * dt;
  vel.z -= drag * vel.z * dt;

  const w = s.swerve;
  const aside = w ? swerved(w, w.at + dt) - swerved(w, w.at) : 0;
  if (w) s.swerve = { ...w, at: w.at + dt };
  const prevX = pos.x;
  const prevY = pos.y;
  const prevZ = pos.z;
  pos.x += vel.x * dt + aside;
  pos.y += vel.y * dt;
  pos.z += vel.z * dt;

  const crossed = (prevZ > 0 && pos.z <= 0) || (prevZ < 0 && pos.z >= 0);
  if (crossed) {
    const f = prevZ / (prevZ - pos.z);
    const cx = prevX + (pos.x - prevX) * f;
    const cy = prevY + (pos.y - prevY) * f;
    const top = netHeightAt(cx);
    if (cy < top - SHUTTLE.tape) {
      // Into the net: drops back on the hitter's side.
      pos.x = cx;
      pos.y = cy;
      pos.z = prevZ;
      vel.z *= -0.1;
      vel.x *= 0.3;
      vel.y = Math.min(vel.y, 0);
      delete s.swerve;
      events.push({ type: 'net' });
    } else if (cy < top) {
      vel.x *= 0.4;
      vel.y *= 0.4;
      vel.z *= 0.4;
      events.push({ type: 'netCord' });
    }
  }

  if (pos.y <= 0) {
    pos.y = 0;
    vel.x = 0;
    vel.y = 0;
    vel.z = 0;
    events.push({ type: 'floor', pos: v3(pos.x, 0, pos.z) });
  }
  return events;
}

/**
 * Step the shuttle for up to maxT seconds, calling cb after every step. Stops when cb
 * returns true or the shuttle reaches the floor.
 */
export function simulateShuttle(
  s: Shuttle,
  maxT: number,
  cb: (s: Shuttle, t: number, ev: ShuttleEvent[]) => void | boolean,
): void {
  const steps = Math.ceil(maxT / SHUTTLE.dt);
  for (let i = 1; i <= steps; i++) {
    const ev = stepShuttle(s, SHUTTLE.dt);
    if (cb(s, i * SHUTTLE.dt, ev) === true) return;
    if (ev.some((e) => e.type === 'floor')) return;
  }
}
