import { Quaternion, Vector3 } from 'three';
import type { Blade } from '../shared/protocol.ts';
import type { LaneInput } from './game.ts';

/** Steering a golden ball: how far a phone is turned to the right or left of how it was held as the ball set off. Times in ms, angles in degrees. */
export const STEER_HAND = {
  /** The arm is still following through as the ball sets off: what it was held like is known once it turns slower than this, deg/s, or after so long. */
  calm: 110, settle: 450,
  /** Turned so little it still goes straight on; and so far it steers as hard as it can. */
  dead: 4, full: 32,
} as const;
const T = STEER_HAND;
const DEG = 180 / Math.PI;
const UP = new Vector3(0, 0, 1);

/** The way the phone's top points, seen from above; or its back, when it is held upright. */
function forwardOf(q: Quaternion): Vector3 {
  const top = new Vector3(0, 1, 0).applyQuaternion(q);
  const way = Math.hypot(top.x, top.y) > 0.5 ? top : new Vector3(0, 0, -1).applyQuaternion(q);
  return way.setZ(0).normalize();
}

/**
 * The phone may be held in any way: flat, upright, or as the throw has left it. Leaning it to the right, turning it like a wheel and pointing it to
 * the right all steer to the right, and lowering the arm does nothing.
 */
export class SteerHand {
  private from: { q: Quaternion; ahead: Vector3 } | null = null;
  private since: number | null = null;
  /** How far it is turned, degrees, + = to the right. */
  turned = 0;

  /** The ball has set off, or is gone. */
  begin(): void {
    this.from = null;
    this.since = null;
    this.turned = 0;
  }

  feed(m: Blade): Extract<LaneInput, { kind: 'tilt' }> {
    const [w, x, y, z] = m.q;
    const q = new Quaternion(x, y, z, w).normalize();
    this.since ??= m.t;
    if (!this.from) {
      const speed = Math.hypot(m.g.at(-6)!, m.g.at(-5)!, m.g.at(-4)!);
      if (speed > T.calm && m.t - this.since < T.settle) return { kind: 'tilt', to: 0 };
      this.from = { q, ahead: forwardOf(q) };
    }
    // The turn since then, about the world's axes.
    const d = q.clone().multiply(this.from.q.clone().invert());
    if (d.w < 0) d.set(-d.x, -d.y, -d.z, -d.w);
    const half = Math.acos(Math.min(1, d.w));
    const k = half < 1e-4 ? 2 : (2 * half) / Math.sin(half);
    const about = new Vector3(d.x, d.y, d.z).multiplyScalar(k * DEG);
    this.turned = about.dot(this.from.ahead) - about.dot(UP);
    const over = Math.max(0, Math.abs(this.turned) - T.dead) / (T.full - T.dead);
    return { kind: 'tilt', to: Math.sign(this.turned) * Math.min(1, over) + 0 };
  }
}
