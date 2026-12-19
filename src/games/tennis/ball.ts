import { COURT, netHeightAt } from './court.ts';
import { len, v3, type Vec3 } from '../../core/vec.ts';

export interface Ball {
  pos: Vec3;
  vel: Vec3;
  /** -1 slice ... +1 topspin */
  spin: number;
}

export type BallEvent = { type: 'bounce'; pos: Vec3 } | { type: 'net'; pos: Vec3 };

export const PHYS = {
  g: 9.81,
  drag: 0.0045,
  magnus: 0.12,
  restitution: 0.75,
  friction: 0.8,
  dt: 1 / 120,
} as const;

/** Advance the ball by dt (mutates b) and return events that happened. */
export function stepBall(b: Ball, dt: number): BallEvent[] {
  const events: BallEvent[] = [];
  const { pos, vel } = b;

  vel.y -= PHYS.g * dt;
  const speed = len(vel);
  const k = PHYS.drag * speed * dt;
  vel.x -= k * vel.x;
  vel.y -= k * vel.y;
  vel.z -= k * vel.z;
  vel.y -= PHYS.magnus * b.spin * Math.hypot(vel.x, vel.z) * dt;

  const prevZ = pos.z;
  const prevX = pos.x;
  const prevY = pos.y;
  pos.x += vel.x * dt;
  pos.y += vel.y * dt;
  pos.z += vel.z * dt;

  const crossed = (prevZ > 0 && pos.z <= 0) || (prevZ < 0 && pos.z >= 0);
  if (crossed) {
    const f = prevZ / (prevZ - pos.z);
    const cx = prevX + (pos.x - prevX) * f;
    const cy = prevY + (pos.y - prevY) * f;
    if (Math.abs(cx) <= COURT.doublesHalfWidth && cy < netHeightAt(cx) + COURT.ballRadius) {
      pos.x = cx;
      pos.y = Math.max(cy, COURT.ballRadius);
      pos.z = prevZ;
      vel.z *= -0.2;
      vel.x *= 0.3;
      events.push({ type: 'net', pos: v3(cx, pos.y, 0) });
      return events;
    }
  }

  if (pos.y < COURT.ballRadius && vel.y < 0) {
    pos.y = COURT.ballRadius;
    vel.y = -vel.y * PHYS.restitution * (b.spin < 0 ? 0.85 : 1);
    const h = Math.min(0.95, Math.max(0.6, PHYS.friction + 0.1 * b.spin));
    vel.x *= h;
    vel.z *= h;
    b.spin *= 0.5;
    events.push({ type: 'bounce', pos: v3(pos.x, 0, pos.z) });
  }
  return events;
}

/** Simulate on a copy; onStep returns true to stop. */
export function simulate(
  b: Ball,
  seconds: number,
  onStep?: (b: Ball, t: number, ev: BallEvent[]) => boolean | void,
): void {
  const c: Ball = { pos: { ...b.pos }, vel: { ...b.vel }, spin: b.spin };
  const steps = Math.ceil(seconds / PHYS.dt);
  for (let i = 1; i <= steps; i++) {
    const ev = stepBall(c, PHYS.dt);
    if (onStep?.(c, i * PHYS.dt, ev) === true) return;
  }
}

export function isBallDead(b: Ball): boolean {
  return len(b.vel) < 0.5 || Math.abs(b.pos.x) > 25 || Math.abs(b.pos.z) > 30 || b.pos.y < -1;
}
